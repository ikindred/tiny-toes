// Calendar-correct baby age. Pure: callers pass `today` (a YYYY-MM-DD string in the app timezone),
// so nothing here reads the clock and it can run on the server or in tests.

const MS_PER_DAY = 86_400_000;
const MONTHS_PER_YEAR = 12;

export interface Ymd { year: number; month: number; day: number }

function parseYmd(value: string): Ymd {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!match) throw new Error(`Invalid date: ${value}`);
  return { year: Number(match[1]), month: Number(match[2]), day: Number(match[3]) };
}

const daysInMonth = (year: number, month: number) => new Date(Date.UTC(year, month, 0)).getUTCDate();

/** Whole days since 1970-01-01 (UTC math, so no DST or timezone drift). */
const dayNumber = ({ year, month, day }: Ymd) => Math.floor(Date.UTC(year, month - 1, day) / MS_PER_DAY);

/**
 * The date `months` after birth. If that month is shorter than the birth day, it clamps to the month's
 * last day. Rule: a baby born Jan 31 completes month 1 on Feb 28 (Feb 29 in a leap year) and month 2
 * on Mar 31; a Feb 29 baby has birthdays on Feb 28 in non-leap years.
 */
export function anniversary(birth: Ymd, months: number): Ymd {
  const index = birth.year * MONTHS_PER_YEAR + (birth.month - 1) + months;
  const year = Math.floor(index / MONTHS_PER_YEAR);
  const month = (index % MONTHS_PER_YEAR) + 1;
  return { year, month, day: Math.min(birth.day, daysInMonth(year, month)) };
}

/** Whole months since birth, plus the days since the last monthly anniversary (always 0..30). */
export function ageParts(birthDate: string, today: string): { months: number; days: number } {
  const birth = parseYmd(birthDate);
  const now = parseYmd(today);
  const todayNumber = dayNumber(now);
  // A birth date in the future is treated as day 0 rather than failing.
  if (todayNumber <= dayNumber(birth)) return { months: 0, days: 0 };

  let months = (now.year - birth.year) * MONTHS_PER_YEAR + (now.month - birth.month);
  while (months > 0 && dayNumber(anniversary(birth, months)) > todayNumber) months--;
  return { months, days: todayNumber - dayNumber(anniversary(birth, months)) };
}

const plural = (count: number, unit: string) => `${count} ${unit}${count === 1 ? "" : "s"}`;

/**
 * "Born today", "12 days old", "1 month, 5 days old", "2 months old",
 * "1 year, 2 months old", "1 year old". Days are dropped from 12 months onward.
 */
export function formatAge(birthDate: string, today: string): string {
  const { months, days } = ageParts(birthDate, today);
  if (months < 1) return days === 0 ? "Born today" : `${plural(days, "day")} old`;
  if (months < MONTHS_PER_YEAR) {
    return `${days ? `${plural(months, "month")}, ${plural(days, "day")}` : plural(months, "month")} old`;
  }
  const years = Math.floor(months / MONTHS_PER_YEAR);
  const rest = months % MONTHS_PER_YEAR;
  return `${rest ? `${plural(years, "year")}, ${plural(rest, "month")}` : plural(years, "year")} old`;
}

/** YYYY-MM-DD for an instant, as the calendar date in `timeZone`. */
export function dateInZone(date: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone }).format(date);
}
