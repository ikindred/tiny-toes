import "server-only";
import { createAdminClient } from "../supabase/admin";
import { sendEmail } from "../email";
import { TZ, TZ_OFFSET } from "../baby";
import { doseKey, localDateOf, type LogKey, type TimeWindow } from "./windows";
import type { NotifyDeps } from "./dispatch";
import type { AppointmentRow, BabyData, MedicationRow, MilkEntryRow } from "./registry";
import { MILK_EXPIRING_LEAD_MS } from "./milk-expiring";
import type { PrefsRow } from "./prefs";

const MIN_MS = 60_000;
const DAY_MS = 24 * 60 * MIN_MS;
/** The longest appointment lead time the prefs allow (14 days), plus a day of slack. */
const APPOINTMENT_HORIZON_MS = 15 * DAY_MS;
/** med_logs dates to load around the window: covers midnight crossings and the longest missed-medication delay. */
const DOSE_DATE_PADDING_MS = DAY_MS;

const must = (error: { message: string } | null, context: string) => {
  if (error) throw new Error(`${context}: ${error.message}`);
};

const isoKey = (key: LogKey) => ({
  user_id: key.userId, kind: key.kind, ref_id: key.refId, scheduled_for: key.scheduledFor.toISOString(),
});

/** Supabase-backed data access for the sender core. Service role: only call after the request is authorized. */
export function createNotifyDeps(appUrl: string): NotifyDeps {
  const admin = createAdminClient();

  async function findLogRow(key: LogKey) {
    const row = isoKey(key);
    const { data, error } = await admin.from("notification_log").select("id,status")
      .eq("user_id", row.user_id).eq("kind", row.kind).eq("ref_id", row.ref_id).eq("scheduled_for", row.scheduled_for)
      .maybeSingle();
    must(error, "read notification_log");
    return data;
  }

  return {
    appUrl, utcOffset: TZ_OFFSET, timeZone: TZ,

    async listMemberships() {
      const { data, error } = await admin.from("baby_members").select("user_id,baby_id");
      must(error, "read baby_members");
      return (data ?? []).map((m) => ({ userId: m.user_id as string, babyId: m.baby_id as string }));
    },

    async loadBabyData(babyId: string, window: TimeWindow): Promise<BabyData> {
      const horizon = new Date(window.to.getTime() + APPOINTMENT_HORIZON_MS).toISOString();
      const milkUntil = new Date(window.to.getTime() + MILK_EXPIRING_LEAD_MS).toISOString();
      const [baby, appointments, medications, doseLogs, milk] = await Promise.all([
        admin.from("babies").select("name,birth_date").eq("id", babyId).maybeSingle(),
        admin.from("appointments").select("id,title,starts_at,location").eq("baby_id", babyId)
          .gt("starts_at", window.from.toISOString()).lte("starts_at", horizon),
        admin.from("medications").select("id,name,dose,times,start_date,end_date,active").eq("baby_id", babyId).eq("active", true),
        admin.from("med_logs").select("medication_id,scheduled_for,scheduled_time").eq("baby_id", babyId)
          .gte("scheduled_for", localDateOf(new Date(window.from.getTime() - DOSE_DATE_PADDING_MS), TZ_OFFSET))
          .lte("scheduled_for", localDateOf(new Date(window.to.getTime() + DOSE_DATE_PADDING_MS), TZ_OFFSET)),
        // Open milk whose discard-by falls inside the expiring window (the kind re-checks the exact window).
        admin.from("quick_logs").select("id,milk_type,milk_state,milk_location,milk_thaw_method,discard_by,milk_closed_at")
          .eq("baby_id", babyId).eq("kind", "milk").is("milk_closed_at", null)
          .gt("discard_by", window.to.toISOString()).lte("discard_by", milkUntil),
      ]);
      must(baby.error, "read babies");
      must(appointments.error, "read appointments");
      must(medications.error, "read medications");
      must(doseLogs.error, "read med_logs");
      must(milk.error, "read milk notes");
      return {
        babyId,
        babyName: (baby.data?.name as string | undefined) ?? "Your baby",
        birthDate: (baby.data?.birth_date as string | null | undefined) ?? null,
        milkEntries: (milk.data ?? []) as MilkEntryRow[],
        appointments: (appointments.data ?? []) as AppointmentRow[],
        medications: (medications.data ?? []) as MedicationRow[],
        givenDoses: new Set((doseLogs.data ?? []).map((l) => doseKey(l.medication_id as string, l.scheduled_for as string, l.scheduled_time as string))),
      };
    },

    async loadPrefs(userId: string, babyId: string) {
      const { data, error } = await admin.from("notification_prefs").select("*")
        .eq("user_id", userId).eq("baby_id", babyId).maybeSingle();
      must(error, "read notification_prefs");
      return (data as PrefsRow | null) ?? null;
    },

    async emailOf(userId: string) {
      const { data, error } = await admin.auth.admin.getUserById(userId);
      if (error) throw new Error("Couldn't look up a member's email.");
      return data.user?.email ?? null;
    },

    async isClaimed(key) {
      const row = await findLogRow(key);
      return row !== null && row.status !== "failed";
    },

    // Claim BEFORE sending: only the run that inserts the row (or re-opens a failed one) may send.
    async claim(key) {
      const { data, error } = await admin.from("notification_log")
        .upsert(isoKey(key), { onConflict: "user_id,kind,ref_id,scheduled_for", ignoreDuplicates: true }).select("id");
      must(error, "claim notification");
      if (data && data.length > 0) return data[0].id as string;

      const existing = await findLogRow(key);
      if (!existing || existing.status !== "failed") return null;
      const { data: reopened, error: reopenError } = await admin.from("notification_log")
        .update({ status: "claimed", error: null }).eq("id", existing.id).eq("status", "failed").select("id");
      must(reopenError, "re-open failed notification");
      return reopened && reopened.length > 0 ? (reopened[0].id as string) : null;
    },

    async markResult(logId, result) {
      const { error } = await admin.from("notification_log").update({
        status: result.status,
        sent_at: result.status === "sent" ? new Date().toISOString() : null,
        error: result.error ? result.error.slice(0, 300) : null,
      }).eq("id", logId);
      must(error, "update notification_log");
    },

    send: (to, message) => sendEmail({ to, ...message }),
    pause: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  };
}
