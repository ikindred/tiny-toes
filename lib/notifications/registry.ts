// The notification kinds. Each kind finds what is due and renders its own email; the sender core
// (dispatch.ts) knows nothing about any specific kind, so adding one later means adding an entry here.
import { renderEmail } from "../email-template.ts";
import type { NotificationKindId, NotificationPrefs, PrefFlag, SkipReason } from "./prefs.ts";
import {
  appointmentReminders, doseInstantsInWindow, formatDoseTime, formatLocal, isDoseGiven, leadPhrase, shiftWindow,
  type TimeWindow,
} from "./windows.ts";

export interface AppointmentRow { id: string; title: string; starts_at: string; location: string | null }
export interface MedicationRow {
  id: string; name: string; dose: string | null; times: string[]; start_date: string; end_date: string | null; active: boolean;
}

/** Everything the kinds need about one baby, loaded once per run. */
export interface BabyData {
  babyId: string;
  babyName: string;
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
  payload: Record<string, unknown>;
}

export interface SkippedItem { kind: NotificationKindId; refId: string; scheduledFor: Date; reason: SkipReason }
export interface RenderEnv { babyName: string; appUrl: string; timeZone: string }
export interface RenderedEmail { subject: string; html: string; text: string }

export interface NotificationKind {
  id: NotificationKindId;
  prefFlag: PrefFlag;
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
    footerLink: { label: "Manage notifications", url: `${env.appUrl}/settings` },
  });
  return { subject: options.subject, html, text };
}

const medicationSchedule = (med: MedicationRow) =>
  ({ times: med.times, startDate: med.start_date, endDate: med.end_date, isActive: med.active });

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
          payload: { name: med.name, dose: med.dose, time: dose.time },
        });
      }
    }
    return { items, skipped };
  },
  render(item, env) {
    const { name, dose, time } = item.payload as { name: string; dose: string | null; time: string };
    return brandedEmail(env, {
      subject: `${env.babyName}: ${name} is due at ${formatDoseTime(time)}`,
      title: `Time for ${name}`,
      paragraphs: [
        `It's time for ${env.babyName}'s ${name}${dose ? ` (${dose})` : ""}.`,
        `Scheduled for ${formatDoseTime(time)}. Open Today and tap Given once it's done.`,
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

/**
 * The registry the sender iterates. To add a kind later (a stub, NOT implemented here):
 *   const birthdayKind: NotificationKind = { id: "birthday_monthly", prefFlag: "...", findDue(ctx) {...}, render(item, env) {...} };
 * then add its id to NotificationKindId, its flag to the prefs, and append it below. dispatch.ts needs no change.
 */
export const NOTIFICATION_KINDS: readonly NotificationKind[] = [appointmentKind, medicationDueKind, missedMedicationKind];
