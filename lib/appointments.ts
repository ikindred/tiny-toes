// Calendar helpers: which group an appointment belongs to, and how a row shows its date. Pure (no clock reads), days are
// calendar days in the app timezone, so an appointment at 11:59 PM is still today and 12:00 AM is tomorrow.
import { dateInZone } from "./age.ts";
import { addDays } from "./quick-days.ts";

export type AppointmentGroup = "today" | "thisWeek" | "later" | "past";
export const GROUP_LABEL: Record<AppointmentGroup, string> = { today: "Today", thisWeek: "This week", later: "Later", past: "Past" };
export const GROUP_ORDER: readonly AppointmentGroup[] = ["today", "thisWeek", "later", "past"];

/** This week is the six days after today; the seventh day out is Later. */
export const THIS_WEEK_DAYS = 6;

export function groupOf(startsAt: string, now: Date, timeZone: string): AppointmentGroup {
  const today = dateInZone(now, timeZone);
  const day = dateInZone(new Date(startsAt), timeZone);
  if (day < today) return "past";
  if (day === today) return "today";
  return day <= addDays(today, THIS_WEEK_DAYS) ? "thisWeek" : "later";
}

/** Appointments by group: upcoming groups soonest first, Past newest first. Empty groups are present but empty. */
export function groupAppointments<T extends { starts_at: string }>(rows: readonly T[], now: Date, timeZone: string): Record<AppointmentGroup, T[]> {
  const groups: Record<AppointmentGroup, T[]> = { today: [], thisWeek: [], later: [], past: [] };
  const byTime = [...rows].sort((a, b) => new Date(a.starts_at).getTime() - new Date(b.starts_at).getTime());
  for (const row of byTime) groups[groupOf(row.starts_at, now, timeZone)].push(row);
  groups.past.reverse();
  return groups;
}

/** The date block on a row: "20" over "NOV". */
export function dateBlock(startsAt: string, timeZone: string): { day: string; month: string } {
  const date = new Date(startsAt);
  return {
    day: new Intl.DateTimeFormat("en-US", { timeZone, day: "numeric" }).format(date),
    month: new Intl.DateTimeFormat("en-US", { timeZone, month: "short" }).format(date).toUpperCase(),
  };
}

/** "9:00 AM" */
export const timeLabel = (startsAt: string, timeZone: string): string =>
  new Intl.DateTimeFormat("en-US", { timeZone, hour: "numeric", minute: "2-digit" }).format(new Date(startsAt));

/** The values a date input and a time input need ("2026-11-20", "09:00") for an appointment being edited. */
export function localParts(startsAt: string, timeZone: string): { date: string; time: string } {
  const date = new Date(startsAt);
  const time = new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(date);
  return { date: dateInZone(date, timeZone), time };
}

export interface AppointmentFields { title: string; startsAt: Date; location: string | null; notes: string | null }

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
const TIME_ONLY = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Reads the add/edit form. Throws a readable message; the time defaults to 09:00 like before. */
export function parseAppointmentForm(get: (name: string) => string | null, utcOffset: string): AppointmentFields {
  const title = get("title")?.trim();
  if (!title) throw new Error("Enter what the appointment is for.");
  const date = get("date");
  if (!date || !DATE_ONLY.test(date)) throw new Error("Choose a date.");
  const time = get("time") || "09:00";
  if (!TIME_ONLY.test(time)) throw new Error("Choose a valid time.");
  const startsAt = new Date(`${date}T${time}:00${utcOffset}`);
  if (Number.isNaN(startsAt.getTime())) throw new Error("Choose a valid date and time.");
  return { title, startsAt, location: get("location")?.trim() || null, notes: get("notes")?.trim() || null };
}
