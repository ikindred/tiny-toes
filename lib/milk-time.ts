// Time handling for milk notes. Pure (callers pass `now`), so the sheet, the server action and `npm test` share it.
// The CDC storage windows live in lib/milk.ts and are not touched here.
import { dateInZone } from "./age.ts";
import { formatRemaining } from "./milk.ts";

/** A clock a minute off is fine; a "pumped" time further in the future than this is rejected. */
export const FUTURE_SKEW_MS = 60_000;

const shiftDay = (ymd: string, days: number): string => {
  const [year, month, day] = ymd.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
};

/** The calendar day before `ymd` (YYYY-MM-DD). Calendar math, so month and year boundaries are exact. */
export const previousDay = (ymd: string): string => shiftDay(ymd, -1);

/**
 * Resolves a changed "time pumped" input. All values are datetime-local strings ("YYYY-MM-DDTHH:mm") in the app
 * timezone. If only the time of day was changed (the date part is the same as before) and the result would be
 * later than now, the person means the most recent past occurrence of that time, so it moves to the day before.
 * If the date itself was changed, the value is kept as typed and the server rejects a future one.
 */
export function resolveLoggedAtInput(previous: string, next: string, nowLocal: string): string {
  if (next <= nowLocal) return next;
  if (next.slice(0, 10) !== previous.slice(0, 10)) return next;
  return `${previousDay(next.slice(0, 10))}${next.slice(10)}`;
}

/** Throws when `at` is later than `now` by more than the allowed clock skew. Never trust the client's date. */
export function assertNotFuture(at: Date, now: Date, skewMs: number = FUTURE_SKEW_MS): void {
  if (at.getTime() > now.getTime() + skewMs) {
    throw new Error("That time is in the future. Pick a time that has already passed.");
  }
}

/**
 * Countdown text, one rule everywhere: under 1h "45m left"; 1h to under 24h "2h 16m left" (never days);
 * 24h or more "1d 2h left"; at or past the deadline "Expired".
 */
export function formatTimeLeft(remainingMs: number): string {
  if (remainingMs <= 0) return "Expired";
  return `${formatRemaining(remainingMs)} left`;
}

const timeOfDay = (date: Date, timeZone: string): string =>
  new Intl.DateTimeFormat("en-US", { timeZone, hour: "numeric", minute: "2-digit", hour12: true })
    .format(date).replace(/\s/g, " ");

const weekday = (date: Date, timeZone: string): string =>
  new Intl.DateTimeFormat("en-US", { timeZone, weekday: "short" }).format(date);

/**
 * "3:15 AM" when it falls today, "Tomorrow 3:15 AM" when tomorrow, otherwise "Sat 3:15 AM".
 * Days are compared on the calendar in `timeZone`, so it never implies a later day than the real one.
 */
export function discardByLabel(discardBy: Date, now: Date, timeZone: string): string {
  const day = dateInZone(discardBy, timeZone);
  const today = dateInZone(now, timeZone);
  const time = timeOfDay(discardBy, timeZone);
  if (day === today) return time;
  if (day === shiftDay(today, 1)) return `Tomorrow ${time}`;
  return `${weekday(discardBy, timeZone)} ${time}`;
}
