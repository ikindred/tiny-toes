// Quick notes filtering on the client: the window is fetched once (all kinds), and these pure functions pick what a
// chip shows. Sections whose rows are all filtered out are hidden; when nothing is left one friendly message shows.
import { DAYS_PER_PAGE, groupLogsByDay, isQuickFilter, type DayGroup, type QuickFilter } from "./quick-days.ts";

/** What the page hands the client for each row: just enough to filter and group; the row itself is pre-rendered. */
export interface FilterableLog { id: string; kind: string; logged_at: string; diaper_changed?: boolean | null }

/** The filter in the URL (`?kind=pee`) when it is valid, otherwise All (null). */
export const parseInitialFilter = (raw: string | null | undefined): QuickFilter | null => (isQuickFilter(raw) ? raw : null);

export const matchesFilter = (kind: string, filter: QuickFilter | null): boolean => filter === null || kind === filter;

/** The day sections for a filter, newest day first, with counts for what is shown. Empty days are left out. */
export function filterSections<T extends FilterableLog>(
  logs: readonly T[], filter: QuickFilter | null, dayOf: (loggedAt: string) => string,
): DayGroup<T>[] {
  return groupLogsByDay(logs.filter((log) => matchesFilter(log.kind, filter)), dayOf);
}

const FILTER_NOUN: Record<QuickFilter, string> = { pee: "pee", poop: "poop", feed: "feed", milk: "milk", sleep: "sleep" };

/** The empty state: "No pee notes in the last 7 days." for a filter, "Nothing logged yet." for All. */
export function emptyMessage(filter: QuickFilter | null, pages: number): string {
  return filter === null ? "Nothing logged yet." : `No ${FILTER_NOUN[filter]} notes in the last ${pages * DAYS_PER_PAGE} days.`;
}

// ---- The filter card: result count, Clear, and the empty state ----

/** "12 notes", "1 note", "0 notes": the number of notes the current filter shows. */
export const resultCountText = (count: number): string => `${count} ${count === 1 ? "note" : "notes"}`;

/** Clear is shown only while a filter other than All is active. */
export const showsClear = (filter: QuickFilter | null): boolean => filter !== null;

/** The single friendly empty note shows when nothing matches (and the load didn't fail), instead of empty cards. */
export const showsEmptyNote = (noteCount: number, hasError: boolean): boolean => noteCount === 0 && !hasError;
