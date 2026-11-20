// Sleep sessions. Pure (no DB, no clock: callers pass `now`), so the server actions, the UI, the later analytics
// page and `npm test` share it. Times in the database are UTC; day boundaries use the app timezone's fixed UTC
// offset ("+08:00" for Asia/Manila, which has no daylight saving).
import { assertNotFuture } from "./milk-time.ts";
import { addDays, startOfDayIso } from "./quick-days.ts";

/** Night is a start from 19:00 up to (not including) 05:00 local time; every other start is a nap. */
export const NIGHT_START_HOUR = 19;
export const NIGHT_END_HOUR = 5;

/** A session open longer than this is probably a forgotten Start, so the UI asks "Still sleeping?". */
export const STILL_SLEEPING_MS = 16 * 60 * 60 * 1000;

const MIN_MS = 60_000;
const DAY_MS = 24 * 60 * MIN_MS;

/** A sleep_sessions row as the database returns it. ended_at null means asleep right now. */
export interface SleepRow { started_at: string; ended_at: string | null }
export interface SleepRowWithId extends SleepRow { id: string }

const timeOf = (iso: string): number => new Date(iso).getTime();

// ---- Night or nap (derived from the start time, never stored) ----

export type SleepKind = "night" | "nap";

export function classifySleep(startedAt: Date, timeZone: string): SleepKind {
  const hour = Number(
    new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", hourCycle: "h23" }).format(startedAt).slice(0, 2),
  );
  return hour >= NIGHT_START_HOUR || hour < NIGHT_END_HOUR ? "night" : "nap";
}

// ---- Durations ----

/** Minutes of sleep inside [rangeStart, rangeEnd): each session is clipped to the range, and an open one counts up to `now`. */
export function sleepMinutesInRange(sessions: readonly SleepRow[], rangeStart: Date, rangeEnd: Date, now: Date): number {
  let totalMs = 0;
  for (const session of sessions) {
    const start = Math.max(timeOf(session.started_at), rangeStart.getTime());
    const end = Math.min(session.ended_at ? timeOf(session.ended_at) : now.getTime(), rangeEnd.getTime());
    if (end > start) totalMs += end - start;
  }
  return totalMs / MIN_MS;
}

/** Sleep minutes for each local calendar day (YYYY-MM-DD). A session that crosses midnight is split between the two days. */
export function dailySleepTotals(
  sessions: readonly SleepRow[], days: readonly string[], utcOffset: string, now: Date,
): { day: string; minutes: number }[] {
  return days.map((day) => ({
    day,
    minutes: sleepMinutesInRange(
      sessions, new Date(startOfDayIso(day, utcOffset)), new Date(startOfDayIso(addDays(day, 1), utcOffset)), now,
    ),
  }));
}

export interface SleepStats {
  totalMinutes: number;
  averageMinutesPerDay: number;
  /** The longest single stretch within the range, in minutes */
  longestMinutes: number;
  napCount: number;
  nightCount: number;
}

/** Totals for a range. Naps and nights are counted by the session's start falling inside the range. */
export function sleepStats(
  sessions: readonly SleepRow[], range: { start: Date; end: Date }, now: Date, timeZone: string,
): SleepStats {
  const dayCount = Math.max(1, Math.round((range.end.getTime() - range.start.getTime()) / DAY_MS));
  const totalMinutes = sleepMinutesInRange(sessions, range.start, range.end, now);
  let longestMinutes = 0;
  let napCount = 0;
  let nightCount = 0;
  for (const session of sessions) {
    longestMinutes = Math.max(longestMinutes, sleepMinutesInRange([session], range.start, range.end, now));
    const startedAt = new Date(session.started_at);
    if (startedAt < range.start || startedAt >= range.end) continue;
    if (classifySleep(startedAt, timeZone) === "night") nightCount += 1;
    else napCount += 1;
  }
  return { totalMinutes, averageMinutesPerDay: totalMinutes / dayCount, longestMinutes, napCount, nightCount };
}

/** "45m", "1h 20m". Whole minutes, rounded down. */
export function formatSleepDuration(ms: number): string {
  const minutes = Math.max(0, Math.floor(ms / MIN_MS));
  return minutes < 60 ? `${minutes}m` : `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}

/** True once an open session has run longer than 16 hours. Closed sessions never prompt. */
export const isStillSleepingPrompt = (session: SleepRow, now: Date): boolean =>
  session.ended_at === null && now.getTime() - timeOf(session.started_at) > STILL_SLEEPING_MS;

// ---- Validation, shared by the server actions and the tests ----

export const SLEEP_MESSAGES = {
  invalidTime: "Enter a valid date and time.",
  endBeforeStart: "The wake-up time must be after the start time.",
  alreadyOpen: "The baby is already marked as sleeping. Wake up first.",
  overlap: "That overlaps another sleep session.",
  notOpen: "This sleep session already ended.",
  notFound: "This sleep session no longer exists.",
} as const;

export interface SleepCandidate {
  startedAt: Date;
  /** null means still sleeping */
  endedAt: Date | null;
  /** The baby's other sessions (at least those ending after startedAt) */
  others: readonly SleepRowWithId[];
  now: Date;
  /** The session being edited, so it isn't compared with itself */
  ignoreId?: string;
}

/**
 * Throws a person-readable Error unless the session is valid: real times, not in the future, end after start,
 * only one open session, and no overlap with the baby's other sessions (an open one runs to infinity).
 */
export function validateSleepSession({ startedAt, endedAt, others, now, ignoreId }: SleepCandidate): void {
  if (Number.isNaN(startedAt.getTime()) || (endedAt && Number.isNaN(endedAt.getTime()))) throw new Error(SLEEP_MESSAGES.invalidTime);
  assertNotFuture(startedAt, now);
  if (endedAt) assertNotFuture(endedAt, now);
  if (endedAt && endedAt.getTime() <= startedAt.getTime()) throw new Error(SLEEP_MESSAGES.endBeforeStart);

  const rivals = others.filter((o) => o.id !== ignoreId);
  if (endedAt === null && rivals.some((o) => o.ended_at === null)) throw new Error(SLEEP_MESSAGES.alreadyOpen);

  const end = endedAt ? endedAt.getTime() : Infinity;
  const overlaps = rivals.some((o) => {
    const otherEnd = o.ended_at ? timeOf(o.ended_at) : Infinity;
    return startedAt.getTime() < otherEnd && timeOf(o.started_at) < end;
  });
  if (overlaps) throw new Error(SLEEP_MESSAGES.overlap);
}

/** Start sleeping at `at` (default now). Returns the start time to store. */
export function planStartSleep(now: Date, at: Date | null, others: readonly SleepRowWithId[]): Date {
  const startedAt = at ?? now;
  validateSleepSession({ startedAt, endedAt: null, others, now });
  return startedAt;
}

/** Wake up at `at` (default now). The session must be open. Returns the wake-up time to store. */
export function planWakeUp(
  session: SleepRowWithId, now: Date, at: Date | null, others: readonly SleepRowWithId[],
): Date {
  if (session.ended_at !== null) throw new Error(SLEEP_MESSAGES.notOpen);
  const endedAt = at ?? now;
  validateSleepSession({ startedAt: new Date(session.started_at), endedAt, others, now, ignoreId: session.id });
  return endedAt;
}

/** Edit start and end (end null = still sleeping). Same rules as start and wake up. */
export function planEditSleep(
  id: string, startedAt: Date, endedAt: Date | null, now: Date, others: readonly SleepRowWithId[],
): { startedAt: Date; endedAt: Date | null } {
  validateSleepSession({ startedAt, endedAt, others, now, ignoreId: id });
  return { startedAt, endedAt };
}

/** A datetime-local value ("YYYY-MM-DDTHH:mm") read as wall-clock time at `utcOffset`. */
export function localInputToDate(value: string | null, utcOffset: string): Date {
  if (!value || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) throw new Error(SLEEP_MESSAGES.invalidTime);
  const date = new Date(`${value}:00${utcOffset}`);
  if (Number.isNaN(date.getTime())) throw new Error(SLEEP_MESSAGES.invalidTime);
  return date;
}

/** Turns a database error into text that is safe and clear to show. */
export function sleepDbMessage(error: { code?: string; message?: string }): string {
  if (error.code === "23P01") return SLEEP_MESSAGES.overlap;
  if (error.code === "23505") return SLEEP_MESSAGES.alreadyOpen;
  if (error.message?.includes("sleep_in_future")) return "That time is in the future. Pick a time that has already passed.";
  if (error.code === "23514") return SLEEP_MESSAGES.endBeforeStart;
  return "Couldn't save the sleep session. Please try again.";
}
