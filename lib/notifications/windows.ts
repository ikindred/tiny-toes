// Pure time math for notifications. Nothing here reads the clock: callers pass `now` and a UTC offset
// ("+08:00" for Asia/Manila, which has no DST), so the cron route and the tests share it.

const MIN_MS = 60_000;
const DAY_MS = 24 * 60 * MIN_MS;

/** The job runs about every 5 minutes; this much lookback tolerates a missed run or two. */
export const LOOKBACK_MS = 15 * MIN_MS;

/** Items due in (from, to]: `from` excluded, `to` included, so consecutive windows never overlap. */
export interface TimeWindow { from: Date; to: Date }

export const makeWindow = (now: Date, lookbackMs: number = LOOKBACK_MS): TimeWindow =>
  ({ from: new Date(now.getTime() - lookbackMs), to: new Date(now.getTime()) });

export const isInWindow = (when: Date, window: TimeWindow): boolean =>
  when.getTime() > window.from.getTime() && when.getTime() <= window.to.getTime();

export const shiftWindow = (window: TimeWindow, ms: number): TimeWindow =>
  ({ from: new Date(window.from.getTime() + ms), to: new Date(window.to.getTime() + ms) });

function offsetMs(utcOffset: string): number {
  const match = /^([+-])(\d{2}):(\d{2})$/.exec(utcOffset);
  if (!match) throw new Error(`Invalid UTC offset: ${utcOffset}`);
  return (match[1] === "-" ? -1 : 1) * (Number(match[2]) * 60 + Number(match[3])) * MIN_MS;
}

/** YYYY-MM-DD of an instant on the wall clock at `utcOffset`. */
export const localDateOf = (instant: Date, utcOffset: string): string =>
  new Date(instant.getTime() + offsetMs(utcOffset)).toISOString().slice(0, 10);

/** The instant at which `date` + `time` ("HH:MM") happens at `utcOffset`, or null if either is malformed. */
export function localInstant(date: string, time: string, utcOffset: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return null;
  const instant = new Date(`${date}T${time}:00${utcOffset}`);
  return Number.isNaN(instant.getTime()) ? null : instant;
}

// ---- Appointments ----

export interface AppointmentReminder { leadMinutes: number; dueAt: Date }

/** Reminders for one appointment that fall inside the window, one per distinct lead time. */
export function appointmentReminders(startsAt: Date, leadMinutes: readonly number[], window: TimeWindow): AppointmentReminder[] {
  return [...new Set(leadMinutes)]
    .filter((lead) => lead > 0)
    .map((lead) => ({ leadMinutes: lead, dueAt: new Date(startsAt.getTime() - lead * MIN_MS) }))
    .filter(({ dueAt }) => isInWindow(dueAt, window));
}

// ---- Medications ----

export interface MedicationSchedule {
  times: readonly string[];
  /** YYYY-MM-DD, first day the medication is taken */
  startDate: string;
  /** YYYY-MM-DD, last day; null means ongoing */
  endDate: string | null;
  isActive: boolean;
}

export interface DoseInstant { date: string; time: string; at: Date }

/** Every scheduled dose whose due instant is inside the window, on active days only. */
export function doseInstantsInWindow(med: MedicationSchedule, window: TimeWindow, utcOffset: string): DoseInstant[] {
  if (!med.isActive) return [];
  const firstDay = Date.parse(`${localDateOf(window.from, utcOffset)}T00:00:00Z`);
  const lastDay = Date.parse(`${localDateOf(window.to, utcOffset)}T00:00:00Z`);
  const doses: DoseInstant[] = [];
  for (let day = firstDay; day <= lastDay; day += DAY_MS) {
    const date = new Date(day).toISOString().slice(0, 10);
    if (date < med.startDate || (med.endDate !== null && date > med.endDate)) continue;
    for (const time of med.times) {
      const at = localInstant(date, time, utcOffset);
      if (at && isInWindow(at, window)) doses.push({ date, time, at });
    }
  }
  return doses.sort((a, b) => a.at.getTime() - b.at.getTime());
}

/** Key shared with med_logs rows: medication + scheduled date + scheduled time. */
export const doseKey = (medicationId: string, date: string, time: string): string => `${medicationId}|${date}|${time}`;

export const isDoseGiven = (given: ReadonlySet<string>, medicationId: string, dose: DoseInstant): boolean =>
  given.has(doseKey(medicationId, dose.date, dose.time));

// ---- Dedupe and display ----

export interface LogKey { userId: string; kind: string; refId: string; scheduledFor: Date }

/** Mirrors notification_log's unique (user_id, kind, ref_id, scheduled_for): equal keys must never send twice. */
export const dedupeKey = ({ userId, kind, refId, scheduledFor }: LogKey): string =>
  `${userId}|${kind}|${refId}|${scheduledFor.toISOString()}`;

/** "in 1 day", "in 1 hour", "in 15 minutes" style phrase for a lead time. */
export function leadPhrase(minutes: number): string {
  if (minutes % 1440 === 0) return `in ${minutes / 1440} ${minutes === 1440 ? "day" : "days"}`;
  if (minutes % 60 === 0) return `in ${minutes / 60} ${minutes === 60 ? "hour" : "hours"}`;
  return `in ${minutes} minutes`;
}

/** "Thu, Nov 19, 2:00 PM" in the given IANA timezone. */
export const formatLocal = (when: Date, timeZone: string): string =>
  new Intl.DateTimeFormat("en-US", {
    timeZone, weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
  }).format(when);

/** "8:00 AM" for an "HH:MM" dose time. */
export function formatDoseTime(time: string): string {
  const [hours, minutes] = time.split(":").map(Number);
  const suffix = hours >= 12 ? "PM" : "AM";
  return `${hours % 12 === 0 ? 12 : hours % 12}:${String(minutes).padStart(2, "0")} ${suffix}`;
}
