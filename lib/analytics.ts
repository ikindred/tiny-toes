// Analytics aggregation. Pure (no DB, no clock: callers pass `now`), so the page and `npm test` share it.
// Days are calendar days in the app timezone (Asia/Manila); every range is whole days, today included.
// Diaper changes come from lib/diaper.ts and sleep from lib/sleep.ts, never recounted here.
import { dateInZone } from "./age.ts";
import { countDiaperChanges } from "./diaper.ts";
import { addDays, startOfDayIso } from "./quick-days.ts";
import { dailySleepTotals, sleepStats, type SleepRow, type SleepStats } from "./sleep.ts";

export const RANGE_KEYS = ["today", "7d", "30d"] as const;
export type RangeKey = (typeof RANGE_KEYS)[number];
export const DEFAULT_RANGE: RangeKey = "7d";
export const RANGE_LABEL: Record<RangeKey, string> = { today: "Today", "7d": "7 days", "30d": "30 days" };
const RANGE_DAYS: Record<RangeKey, number> = { today: 1, "7d": 7, "30d": 30 };

export const TAB_KEYS = ["overview", "feeding", "sleep"] as const;
export type TabKey = (typeof TAB_KEYS)[number];
export const DEFAULT_TAB: TabKey = "overview";
export const TAB_LABEL: Record<TabKey, string> = { overview: "Overview", feeding: "Feeding and milk", sleep: "Sleep" };

export const parseRange = (raw: string | undefined): RangeKey => (RANGE_KEYS as readonly string[]).includes(raw ?? "") ? (raw as RangeKey) : DEFAULT_RANGE;
export const parseTab = (raw: string | undefined): TabKey => (TAB_KEYS as readonly string[]).includes(raw ?? "") ? (raw as TabKey) : DEFAULT_TAB;

export interface Zone { timeZone: string; utcOffset: string }
/** Whole local days, oldest first, with the instants that bound them: [start, end). */
export interface Range {
  key: RangeKey; days: string[]; start: Date; end: Date;
  /** Days that have actually passed: the completed days plus today's share so far (at least 1/24). Divides every average. */
  elapsedDays: number;
}

const DAY_MS = 24 * 60 * 60_000;
/** Today never counts for less than an hour, so an average can't divide by zero just after midnight. */
const MIN_TODAY_FRACTION = 1 / 24;

export function buildRange(key: RangeKey, now: Date, zone: Zone): Range {
  const today = dateInZone(now, zone.timeZone);
  const count = RANGE_DAYS[key];
  const days = Array.from({ length: count }, (_, i) => addDays(today, i - (count - 1)));
  const start = new Date(startOfDayIso(days[0], zone.utcOffset));
  const end = new Date(startOfDayIso(addDays(today, 1), zone.utcOffset));
  const todayShare = Math.min(1, Math.max(MIN_TODAY_FRACTION, (now.getTime() - (end.getTime() - DAY_MS)) / DAY_MS));
  return { key, days, start, end, elapsedDays: count - 1 + todayShare };
}

const MIN_MS = 60_000;
const inRange = (iso: string, range: Range): boolean => {
  const t = new Date(iso).getTime();
  return t >= range.start.getTime() && t < range.end.getTime();
};
const mean = (values: readonly number[]): number | null =>
  values.length === 0 ? null : values.reduce((sum, v) => sum + v, 0) / values.length;

/** Today is raw totals only: an average over part of one day is a projection, so it is left out of the view model. */
export const showsAverages = (range: Range): boolean => range.key !== "today";

export interface DayValue { day: string; value: number }
/** `perDay` is absent for the Today range. */
export interface Series { total: number; perDay?: number; days: DayValue[] }

/** Counts per local day for rows already filtered to the range; `count` decides how many of a day's rows to count. */
function seriesOf<T extends { at: string }>(rows: readonly T[], range: Range, zone: Zone, count: (dayRows: T[]) => number): Series {
  const byDay = new Map<string, T[]>(range.days.map((day) => [day, []]));
  for (const row of rows) byDay.get(dateInZone(new Date(row.at), zone.timeZone))?.push(row);
  const days = range.days.map((day) => ({ day, value: count(byDay.get(day) ?? []) }));
  const total = days.reduce((sum, d) => sum + d.value, 0);
  return { total, days, ...(showsAverages(range) ? { perDay: total / range.elapsedDays } : {}) };
}

// ---- Overview ----

export interface LogRow { kind: string; logged_at: string; diaper_changed?: boolean | null; milk_batch_id?: string | null }

export interface Overview {
  pee: Series; poop: Series; feeds: Series; diaperChanges: Series;
  sleep: { totalMinutes: number; perDayMinutes?: number; days: DayValue[] };
}

export function overviewStats(logs: readonly LogRow[], sessions: readonly SleepRow[], range: Range, now: Date, zone: Zone): Overview {
  const rows = logs.filter((l) => inRange(l.logged_at, range)).map((l) => ({ ...l, at: l.logged_at }));
  const ofKind = (kind: string) => seriesOf(rows.filter((r) => r.kind === kind), range, zone, (d) => d.length);
  const daily = dailySleepTotals(sessions, range.days, zone.utcOffset, now);
  const totalMinutes = daily.reduce((sum, d) => sum + d.minutes, 0);
  return {
    pee: ofKind("pee"), poop: ofKind("poop"), feeds: ofKind("feed"),
    diaperChanges: seriesOf(rows, range, zone, countDiaperChanges),
    sleep: {
      totalMinutes, days: daily.map((d) => ({ day: d.day, value: d.minutes })),
      ...(showsAverages(range) ? { perDayMinutes: totalMinutes / range.elapsedDays } : {}),
    },
  };
}

// ---- Feeding ----

export interface FeedingStats {
  feeds: Series;
  /** Average minutes between consecutive feeds in the range; null with fewer than two feeds */
  averageGapMinutes: number | null;
  linked: number; unlinked: number;
  /** Share of feeds with milk linked (0..1); null with no feeds */
  linkedShare: number | null;
}

export function feedingStats(logs: readonly LogRow[], range: Range, zone: Zone): FeedingStats {
  const feeds = logs.filter((l) => l.kind === "feed" && inRange(l.logged_at, range));
  const times = feeds.map((f) => new Date(f.logged_at).getTime()).sort((a, b) => a - b);
  const gaps = times.slice(1).map((t, i) => (t - times[i]) / MIN_MS);
  const linked = feeds.filter((f) => Boolean(f.milk_batch_id)).length;
  return {
    feeds: seriesOf(feeds.map((f) => ({ at: f.logged_at })), range, zone, (d) => d.length),
    averageGapMinutes: mean(gaps),
    linked, unlinked: feeds.length - linked,
    linkedShare: feeds.length === 0 ? null : linked / feeds.length,
  };
}

// ---- Milk (batches and events, never volume, never the cached columns) ----

export interface MilkBatchEvents { id: string; events: { kind: string; at: string }[] }

export interface MilkStats {
  pumped: Series;
  finished: number; leftover: number; discarded: number;
  /** Average minutes from pump to the first feed that used the batch; null when none was first used in the range */
  averagePumpToUseMinutes: number | null;
  firstUseCount: number;
  /** Batches discarded in the range that were never fed (no leftover or finished step, ever) */
  wasted: number;
}

const USE_KINDS = ["finished", "leftover"];
const earliest = (events: MilkBatchEvents["events"], kinds: readonly string[]): number | null => {
  const times = events.filter((e) => kinds.includes(e.kind)).map((e) => new Date(e.at).getTime());
  return times.length === 0 ? null : Math.min(...times);
};

/**
 * Each batch carries its whole live history, so a batch pumped before the range but used inside it counts its use in
 * the range. A step counts once per batch, on the day it happened.
 */
export function milkStats(batches: readonly MilkBatchEvents[], range: Range, zone: Zone): MilkStats {
  const inWindow = (kind: string, batch: MilkBatchEvents) =>
    batch.events.some((e) => e.kind === kind && inRange(e.at, range));
  const pumpedRows = batches.flatMap((b) => b.events.filter((e) => e.kind === "pumped" && inRange(e.at, range)).map((e) => ({ at: e.at })));
  const useDelays: number[] = [];
  let wasted = 0;
  for (const batch of batches) {
    const pumpedAt = earliest(batch.events, ["pumped"]);
    const firstUse = earliest(batch.events, USE_KINDS);
    if (pumpedAt !== null && firstUse !== null && inRange(new Date(firstUse).toISOString(), range)) {
      useDelays.push(Math.max(0, firstUse - pumpedAt) / MIN_MS);
    }
    if (firstUse === null && inWindow("discarded", batch)) wasted += 1;
  }
  return {
    pumped: seriesOf(pumpedRows, range, zone, (d) => d.length),
    finished: batches.filter((b) => inWindow("finished", b)).length,
    leftover: batches.filter((b) => inWindow("leftover", b)).length,
    discarded: batches.filter((b) => inWindow("discarded", b)).length,
    averagePumpToUseMinutes: mean(useDelays),
    firstUseCount: useDelays.length,
    wasted,
  };
}

// ---- Sleep ----

export interface SleepTab {
  stats: Omit<SleepStats, "averageMinutesPerDay"> & { averageMinutesPerDay?: number };
  days: DayValue[]; hasData: boolean;
}

export function sleepTab(sessions: readonly SleepRow[], range: Range, now: Date, zone: Zone): SleepTab {
  const { averageMinutesPerDay: _unused, ...raw } = sleepStats(sessions, { start: range.start, end: range.end }, now, zone.timeZone);
  void _unused;
  // The same elapsed-days divisor as every other average on the page; none for Today.
  const stats = showsAverages(range) ? { ...raw, averageMinutesPerDay: raw.totalMinutes / range.elapsedDays } : raw;
  const days = dailySleepTotals(sessions, range.days, zone.utcOffset, now).map((d) => ({ day: d.day, value: d.minutes }));
  return { stats, days, hasData: stats.totalMinutes > 0 };
}

// ---- Display ----

/** "2.4" for an average count, "0" when there is nothing (never NaN). */
export const formatAverage = (value: number): string => (Number.isFinite(value) ? String(Math.round(value * 10) / 10) : "0");

/** "45m", "1h 20m", or a dash for "no data". */
export function formatMinutes(minutes: number | null): string {
  if (minutes === null || !Number.isFinite(minutes)) return "–";
  const whole = Math.max(0, Math.round(minutes));
  return whole < 60 ? `${whole}m` : `${Math.floor(whole / 60)}h ${whole % 60}m`;
}

export const formatPercent = (share: number | null): string => (share === null ? "–" : `${Math.round(share * 100)}%`);
