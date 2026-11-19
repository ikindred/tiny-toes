// Birthday milestones. Pure, and calendar-correct: it reuses the month-end rule from age.ts (a baby born on the
// 31st has the monthly birthday on a short month's last day; a Feb 29 baby celebrates on Feb 28 in non-leap years).
import { anniversary, formatAge, type Ymd } from "../age.ts";
import { localDateOf, localInstant } from "./windows.ts";

/** Local time on the milestone date when the email becomes due. */
export const BIRTHDAY_SEND_TIME = "08:00";

export type BirthdayMilestone =
  | { kind: "birthday_monthly"; months: number }
  | { kind: "birthday_yearly"; years: number };

function parseYmd(value: string): Ymd | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  return match ? { year: Number(match[1]), month: Number(match[2]), day: Number(match[3]) } : null;
}

/**
 * The milestone that falls on `today` (YYYY-MM-DD in the app timezone), or null.
 * Monthly milestones are months 1 to 11 only; month 12 and every later multiple of 12 is a yearly birthday.
 */
export function birthdayMilestoneOn(birthDate: string, today: string): BirthdayMilestone | null {
  const birth = parseYmd(birthDate);
  const now = parseYmd(today);
  if (!birth || !now) return null;

  const months = (now.year - birth.year) * 12 + (now.month - birth.month);
  if (months < 1) return null;
  const day = anniversary(birth, months);
  if (day.year !== now.year || day.month !== now.month || day.day !== now.day) return null;

  if (months % 12 === 0) return { kind: "birthday_yearly", years: months / 12 };
  return months < 12 ? { kind: "birthday_monthly", months } : null;
}

export interface BirthdayDue {
  milestone: BirthdayMilestone;
  /** The local date of the milestone, YYYY-MM-DD */
  date: string;
  /** 08:00 local on that date */
  dueAt: Date;
}

/**
 * A milestone that is due now: today is a milestone date and the clock is at or past 08:00 local. The route runs
 * every few minutes, so the first run after 08:00 sends it and the dedupe key stops any repeat.
 */
export function birthdayDueAt(birthDate: string | null, now: Date, utcOffset: string): BirthdayDue | null {
  if (!birthDate) return null;
  const date = localDateOf(now, utcOffset);
  const milestone = birthdayMilestoneOn(birthDate, date);
  if (!milestone) return null;
  const dueAt = localInstant(date, BIRTHDAY_SEND_TIME, utcOffset);
  if (!dueAt || now.getTime() < dueAt.getTime()) return null;
  return { milestone, date, dueAt };
}

const plural = (count: number, unit: string) => `${count} ${unit}${count === 1 ? "" : "s"}`;

/** "Kyra is 3 months old today" / "Kyra turns 1 today". */
export function birthdayHeadline(babyName: string, milestone: BirthdayMilestone): string {
  return milestone.kind === "birthday_monthly"
    ? `${babyName} is ${plural(milestone.months, "month")} old today`
    : `${babyName} turns ${milestone.years} today`;
}

/** The age as formatted everywhere else in the app, e.g. "3 months old" or "1 year old". */
export const birthdayAgeText = (birthDate: string, today: string): string => formatAge(birthDate, today);
