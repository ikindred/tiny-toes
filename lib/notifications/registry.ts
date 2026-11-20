// The notification kinds. Each kind finds what is due and renders its own email; the sender core
// (dispatch.ts) knows nothing about any specific kind, so adding one later means adding an entry here.
import { renderEmail } from "../email-template.ts";
import type { NotificationKindId, NotificationPrefs, PrefFlag, SkipReason } from "./prefs.ts";
import {
  appointmentReminders, doseInstantsInWindow, formatDoseTime, formatLocal, isDoseGiven, leadPhrase, shiftWindow,
  type TimeWindow,
} from "./windows.ts";
import { birthdayAgeText, birthdayDueAt, birthdayHeadline } from "./birthdays.ts";
import { isMilkExpiringNow } from "./milk-expiring.ts";
import { reminderSchedule } from "../med-schedule.ts";
import {
  EXPIRED_MESSAGE, MILK_GUIDANCE_NOTE, describeMilk, warningLines,
  type MilkLocation, type MilkState, type MilkThawMethod, type MilkType,
} from "../milk.ts";

export interface AppointmentRow { id: string; title: string; starts_at: string; location: string | null }
export interface MedicationRow {
  id: string; name: string; dose: string | null; times: string[]; start_date: string; end_date: string | null; active: boolean;
  /** The per-medication "Email me a reminder" switch; rows from before it existed count as on */
  email_reminder?: boolean | null;
  notes?: string | null;
}

/** An open milk quick-log as the expiring-milk kind needs it. */
export interface MilkEntryRow {
  id: string;
  milk_type: MilkType;
  milk_state: MilkState;
  milk_location: MilkLocation | null;
  milk_thaw_method: MilkThawMethod | null;
  /** quick_logs.discard_by, computed and stored by lib/milk.ts */
  discard_by: string;
  milk_closed_at: string | null;
}

/** Everything the kinds need about one baby, loaded once per run. */
export interface BabyData {
  babyId: string;
  babyName: string;
  /** YYYY-MM-DD; null when the baby has no date of birth (birthday kinds then skip silently) */
  birthDate: string | null;
  /** Open milk notes whose discard-by is close; anything else is irrelevant to the kinds */
  milkEntries: MilkEntryRow[];
  appointments: AppointmentRow[];
  medications: MedicationRow[];
  /** med_logs rows as "medicationId|date|time" keys */
  givenDoses: ReadonlySet<string>;
}

export interface FindContext { window: TimeWindow; prefs: NotificationPrefs; data: BabyData; utcOffset: string }

export interface DueItem {
  kind: NotificationKindId;
  refId: string;
  /** Part of the dedupe key; stays fixed even if the member later changes a lead time or delay. */
  scheduledFor: Date;
  /** The moment the email should go out. */
  dueAt: Date;
  /** Human-readable dedupe label for reports, e.g. "birthday_monthly:<baby>:3". Defaults to kind:ref:time. */
  label?: string;
  payload: Record<string, unknown>;
}

export interface SkippedItem { kind: NotificationKindId; refId: string; scheduledFor: Date; reason: SkipReason }
export interface RenderEnv { babyName: string; appUrl: string; timeZone: string }
export interface RenderedEmail { subject: string; html: string; text: string }

export interface NotificationKind {
  id: NotificationKindId;
  prefFlag: PrefFlag;
  /**
   * Whether events due before the member last saved their settings are skipped. True (the default) suits
   * short-window kinds; date-based kinds that stay relevant all day set it to false.
   */
  appliesChangeGate?: boolean;
  findDue(context: FindContext): { items: DueItem[]; skipped: SkippedItem[] };
  render(item: DueItem, env: RenderEnv): RenderedEmail;
}

const MIN_MS = 60_000;

function brandedEmail(env: RenderEnv, options: {
  subject: string; title: string; paragraphs: string[]; ctaLabel: string; path: string;
}): RenderedEmail {
  const { html, text } = renderEmail({
    title: options.title,
    preheader: options.paragraphs[0] ?? options.title,
    paragraphs: options.paragraphs,
    ctaLabel: options.ctaLabel,
    ctaUrl: `${env.appUrl}${options.path}`,
    footerNote: `You're getting this because you're a member of ${env.babyName}'s diary.`,
    footerLink: { label: "Manage notifications", url: `${env.appUrl}/settings/notifications` },
  });
  return { subject: options.subject, html, text };
}

/** Reminders and missed-dose alerts follow the same schedule: readable times, active, not ended, emails switched on. */
const medicationSchedule = (med: MedicationRow) => reminderSchedule(med);

// ---- 1. appointment_reminder ----

const appointmentKind: NotificationKind = {
  id: "appointment_reminder",
  prefFlag: "appointmentReminders",
  findDue({ window, prefs, data }) {
    const items: DueItem[] = [];
    for (const appointment of data.appointments) {
      const startsAt = new Date(appointment.starts_at);
      for (const { leadMinutes, dueAt } of appointmentReminders(startsAt, prefs.appointmentLeadMinutes, window)) {
        items.push({
          kind: "appointment_reminder", refId: appointment.id, scheduledFor: dueAt, dueAt,
          payload: { title: appointment.title, startsAt: appointment.starts_at, location: appointment.location, leadMinutes },
        });
      }
    }
    return { items, skipped: [] };
  },
  render(item, env) {
    const { title, startsAt, location, leadMinutes } = item.payload as {
      title: string; startsAt: string; location: string | null; leadMinutes: number;
    };
    const phrase = leadPhrase(leadMinutes);
    return brandedEmail(env, {
      subject: `${title} ${phrase}`,
      title: `${title} ${phrase}`,
      paragraphs: [
        `${env.babyName} has an appointment ${phrase}.`,
        `When: ${formatLocal(new Date(startsAt), env.timeZone)}`,
        ...(location ? [`Where: ${location}`] : []),
      ],
      ctaLabel: "Open calendar", path: "/calendar",
    });
  },
};

// ---- 2. medication_due ----

const medicationDueKind: NotificationKind = {
  id: "medication_due",
  prefFlag: "medicationReminders",
  findDue({ window, data, utcOffset }) {
    const items: DueItem[] = [];
    const skipped: SkippedItem[] = [];
    for (const med of data.medications) {
      for (const dose of doseInstantsInWindow(medicationSchedule(med), window, utcOffset)) {
        if (isDoseGiven(data.givenDoses, med.id, dose)) {
          skipped.push({ kind: "medication_due", refId: med.id, scheduledFor: dose.at, reason: "already_given" });
          continue;
        }
        items.push({
          kind: "medication_due", refId: med.id, scheduledFor: dose.at, dueAt: dose.at,
          payload: { name: med.name, dose: med.dose, time: dose.time, notes: med.notes ?? null },
        });
      }
    }
    return { items, skipped };
  },
  render(item, env) {
    const { name, dose, time, notes } = item.payload as { name: string; dose: string | null; time: string; notes?: string | null };
    return brandedEmail(env, {
      subject: `${env.babyName}: ${name} is due at ${formatDoseTime(time)}`,
      title: `Time for ${name}`,
      paragraphs: [
        `It's time for ${env.babyName}'s ${name}${dose ? ` (${dose})` : ""}.`,
        `Scheduled for ${formatDoseTime(time)}. Open Today and tap Given once it's done.`,
        ...(notes ? [`Note: ${notes}`] : []),
      ],
      ctaLabel: "Open Today", path: "/",
    });
  },
};

// ---- 3. missed_medication ----

const missedMedicationKind: NotificationKind = {
  id: "missed_medication",
  prefFlag: "missedMedAlerts",
  findDue({ window, prefs, data, utcOffset }) {
    const items: DueItem[] = [];
    const skipped: SkippedItem[] = [];
    const delayMs = prefs.missedMedDelayMinutes * MIN_MS;
    // A dose is "missed" delayMs after it was due, so look for doses due that long before the window.
    const dueWindow = shiftWindow(window, -delayMs);
    for (const med of data.medications) {
      for (const dose of doseInstantsInWindow(medicationSchedule(med), dueWindow, utcOffset)) {
        if (isDoseGiven(data.givenDoses, med.id, dose)) {
          skipped.push({ kind: "missed_medication", refId: med.id, scheduledFor: dose.at, reason: "already_given" });
          continue;
        }
        items.push({
          kind: "missed_medication", refId: med.id, scheduledFor: dose.at,
          dueAt: new Date(dose.at.getTime() + delayMs),
          payload: { name: med.name, dose: med.dose, time: dose.time },
        });
      }
    }
    return { items, skipped };
  },
  render(item, env) {
    const { name, time } = item.payload as { name: string; time: string };
    return brandedEmail(env, {
      subject: `${env.babyName}: ${name} isn't marked as given`,
      title: `${name} may have been missed`,
      paragraphs: [
        `${name} was due at ${formatDoseTime(time)} and hasn't been marked Given yet.`,
        "If it's already been given, open Today and tap Given so the log is right.",
      ],
      ctaLabel: "Open Today", path: "/",
    });
  },
};


// ---- 4 and 5. birthday_monthly / birthday_yearly ----

function birthdayKind(id: "birthday_monthly" | "birthday_yearly", prefFlag: PrefFlag): NotificationKind {
  return {
    id, prefFlag, appliesChangeGate: false,
    findDue({ window, data, utcOffset }) {
      // Date-based, not window-based: due from 08:00 local on the milestone date until the dedupe row exists.
      const due = birthdayDueAt(data.birthDate, window.to, utcOffset);
      if (!due || due.milestone.kind !== id) return { items: [], skipped: [] };
      const number = due.milestone.kind === "birthday_monthly" ? due.milestone.months : due.milestone.years;
      return {
        items: [{
          kind: id, refId: data.babyId, scheduledFor: due.dueAt, dueAt: due.dueAt,
          label: `${id}:${data.babyId}:${number}`,
          payload: { milestone: due.milestone, birthDate: data.birthDate, date: due.date },
        }],
        skipped: [],
      };
    },
    render(item, env) {
      const { milestone, birthDate, date } = item.payload as {
        milestone: Parameters<typeof birthdayHeadline>[1]; birthDate: string; date: string;
      };
      const headline = birthdayHeadline(env.babyName, milestone);
      return brandedEmail(env, {
        subject: headline,
        title: headline,
        paragraphs: [
          `That makes ${env.babyName} ${birthdayAgeText(birthDate, date)}.`,
          "A good day to write down a memory or add a photo to the diary.",
        ],
        ctaLabel: "Open the diary", path: "/diary",
      });
    },
  };
}

const birthdayMonthlyKind = birthdayKind("birthday_monthly", "birthdayMonthly");
const birthdayYearlyKind = birthdayKind("birthday_yearly", "birthdayYearly");

// ---- 6. milk_expiring ----

const milkExpiringKind: NotificationKind = {
  id: "milk_expiring",
  prefFlag: "milkExpiring",
  appliesChangeGate: false,
  findDue({ window, data }) {
    const now = window.to;
    const items: DueItem[] = [];
    for (const entry of data.milkEntries) {
      const discardBy = new Date(entry.discard_by);
      const candidate = { discardBy, location: entry.milk_location, isClosed: entry.milk_closed_at !== null };
      if (!isMilkExpiringNow(candidate, now)) continue;
      // The discard-by time is part of the key, so editing it later can alert again.
      items.push({
        kind: "milk_expiring", refId: entry.id, scheduledFor: discardBy, dueAt: now,
        label: `milk_expiring:${entry.id}:${discardBy.toISOString()}`,
        payload: {
          type: entry.milk_type, state: entry.milk_state, location: entry.milk_location,
          thawMethod: entry.milk_thaw_method, discardBy: entry.discard_by,
        },
      });
    }
    return { items, skipped: [] };
  },
  render(item, env) {
    const p = item.payload as {
      type: MilkType; state: MilkState; location: MilkLocation | null; thawMethod: MilkThawMethod | null; discardBy: string;
    };
    const selection = { type: p.type, state: p.state, location: p.location, thawMethod: p.thawMethod };
    return brandedEmail(env, {
      subject: `${env.babyName}: milk needs to be used soon`,
      title: "Milk expires soon",
      paragraphs: [
        `${describeMilk(selection)} has to be discarded by ${formatLocal(new Date(p.discardBy), env.timeZone)}.`,
        ...warningLines(selection).map((w) => w.message),
        `When the time is up: ${EXPIRED_MESSAGE}`,
        MILK_GUIDANCE_NOTE,
      ],
      ctaLabel: "Open Quick notes", path: "/quick",
    });
  },
};

/**
 * The registry the sender iterates. To add a kind later: write a NotificationKind { id, prefFlag, findDue, render },
 * add its id to NotificationKindId and its flag to the prefs (prefs.ts, plus a boolean column), and append it below.
 * dispatch.ts needs no change.
 */
export const NOTIFICATION_KINDS: readonly NotificationKind[] = [
  appointmentKind, medicationDueKind, missedMedicationKind, birthdayMonthlyKind, birthdayYearlyKind, milkExpiringKind,
];
