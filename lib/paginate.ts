// Supabase returns at most 1000 rows per request. This reads a query page by page so a busy range isn't silently cut.

export const PAGE_SIZE = 1000;
export const MAX_PAGES = 10;

interface PageResult<T> { data: T[] | null; error: { message: string } | null }

export interface Paged<T> {
  rows: T[];
  /** True when the page limit was reached while more rows may remain: the rows are the first (newest) ones only. */
  isTruncated: boolean;
  error: { message: string } | null;
}

/**
 * Calls `fetchPage(from, to)` (inclusive row numbers, for `.range(from, to)`) until a page comes back short.
 * The query must have a stable order (newest first, with a tiebreaker) so pages don't overlap or skip.
 * Stops after `maxPages`; if the last allowed page was full, the result is flagged as truncated.
 */
export async function fetchAllPages<T>(
  fetchPage: (from: number, to: number) => PromiseLike<PageResult<T>>,
  pageSize: number = PAGE_SIZE, maxPages: number = MAX_PAGES,
): Promise<Paged<T>> {
  const rows: T[] = [];
  for (let page = 0; page < maxPages; page += 1) {
    const from = page * pageSize;
    const { data, error } = await fetchPage(from, from + pageSize - 1);
    if (error) return { rows: [], isTruncated: false, error };
    const batch = data ?? [];
    rows.push(...batch);
    if (batch.length < pageSize) return { rows, isTruncated: false, error: null };
  }
  return { rows, isTruncated: true, error: null };
}
