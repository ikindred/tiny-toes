// Pure helpers for the Quick notes history: local-day grouping, per-day counts, headings, and paging windows.
// No clock reads and no server imports, so they run on the server and under `npm test`.

export type QuickKind = "pee" | "poop" | "feed" | "milk";

/** Order used for the day-heading counts and the filter chips. */
export const QUICK_KIND_ORDER: readonly QuickKind[] = ["feed", "pee", "poop", "milk"];

export const isQuickKind = (value: string | null | undefined): value is QuickKind =>
  value != null && (QUICK_KIND_ORDER as readonly string[]).includes(value);

/** What the Quick notes filter chips can select: a kind, or sleep sessions. (Legacy diaper_change rows show under All.) */
export type QuickFilter = QuickKind | "sleep";
export const QUICK_FILTERS: readonly QuickFilter[] = [...QUICK_KIND_ORDER, "sleep"];
export const isQuickFilter = (value: string | null | undefined): value is QuickFilter =>
  value != null && (QUICK_FILTERS as readonly string[]).includes(value);

export const DAYS_PER_PAGE = 7;
export const MAX_PAGES = 52;

/** `?pages=` as a safe whole number from 1 to MAX_PAGES. */
export function parsePages(raw: string | undefined): number {
  const parsed = Number.parseInt(raw ?? "", 10);
  return Number.isFinite(parsed) ? Math.min(Math.max(parsed, 1), MAX_PAGES) : 1;
}

/** YYYY-MM-DD shifted by whole days (UTC math, so no DST or timezone drift). */
export function addDays(ymd: string, days: number): string {
  const [year, month, day] = ymd.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

/** First local day shown when `pages` pages of 7 days are loaded (today counts as day 1). */
export const windowStartYmd = (today: string, pages: number): string => addDays(today, -(pages * DAYS_PER_PAGE - 1));

/** UTC instant at which a local calendar day starts, given the zone's fixed UTC offset ("+08:00"). */
export const startOfDayIso = (ymd: string, utcOffset: string): string => new Date(`${ymd}T00:00:00${utcOffset}`).toISOString();

import { countDiaperChanges } from "./diaper.ts";

export type KindCounts = Partial<Record<QuickKind, number>>;

export interface DayGroup<T> {
  /** Local calendar day, YYYY-MM-DD */
  day: string;
  logs: T[];
  counts: KindCounts;
  /** Diaper changes that day: tagged pee/poop plus dry changes (see lib/diaper.ts) */
  diaperChanges: number;
}

const countKinds = (logs: readonly { kind: string }[]): KindCounts =>
  logs.reduce<KindCounts>((counts, { kind }) => (
    isQuickKind(kind) ? { ...counts, [kind]: (counts[kind] ?? 0) + 1 } : counts
  ), {});

/** Groups logs by local day, newest day first; rows keep their input order within a day. */
export function groupLogsByDay<T extends { kind: string; logged_at: string; diaper_changed?: boolean | null }>(
  logs: readonly T[], dayOf: (loggedAt: string) => string,
): DayGroup<T>[] {
  const byDay = new Map<string, T[]>();
  for (const log of logs) {
    const day = dayOf(log.logged_at);
    byDay.set(day, [...(byDay.get(day) ?? []), log]);
  }
  return [...byDay.entries()]
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([day, dayLogs]) => ({ day, logs: dayLogs, counts: countKinds(dayLogs), diaperChanges: countDiaperChanges(dayLogs) }));
}

/** "Today", "Yesterday", then "Tue, Nov 17" (with the year when it isn't the current one). */
export function dayHeading(day: string, today: string): string {
  if (day === today) return "Today";
  if (day === addDays(today, -1)) return "Yesterday";
  const isSameYear = day.slice(0, 4) === today.slice(0, 4);
  return new Date(`${day}T00:00:00Z`).toLocaleDateString("en-PH", {
    timeZone: "UTC", weekday: "short", month: "short", day: "numeric", ...(isSameYear ? {} : { year: "numeric" }),
  });
}

const COUNT_LABEL: Record<QuickKind, readonly [string, string]> = {
  feed: ["feed", "feeds"], pee: ["pee", "pees"], poop: ["poop", "poops"], milk: ["milk note", "milk notes"],
};

/** "3 feeds · 5 pees · 2 poops · 4 diaper changes"; kinds with no logs are left out. */
export function formatDayCounts(counts: KindCounts, diaperChanges = 0): string {
  const kindParts = QUICK_KIND_ORDER
    .filter((kind) => (counts[kind] ?? 0) > 0)
    .map((kind) => {
      const count = counts[kind] ?? 0;
      return `${count} ${COUNT_LABEL[kind][count === 1 ? 0 : 1]}`;
    });
  const diaperPart = diaperChanges > 0 ? [`${diaperChanges} diaper ${diaperChanges === 1 ? "change" : "changes"}`] : [];
  return [...kindParts, ...diaperPart].join(" · ");
}

/** /quick with only the non-default filters in the query string. */
export function quickHref({ kind, pages }: { kind: QuickFilter | null; pages: number }): string {
  const query = [kind ? `kind=${kind}` : null, pages > 1 ? `pages=${pages}` : null].filter(Boolean).join("&");
  return query ? `/quick?${query}` : "/quick";
}
