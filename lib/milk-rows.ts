// Which milk rows show where. Pure: events are the source of truth, the cached columns are only a fallback.
import { deriveBatch, isMilkEventKind, isRecentlyClosed, isTerminalStatus, type LifecycleEvent } from "./milk-lifecycle.ts";
import type { MilkType } from "./milk.ts";

export interface TraceEvent {
  id?: string; kind: string; at: string; note?: string | null; voided_at?: string | null;
  /** The times this step had before it was corrected, oldest first */
  editedFrom?: string[];
  /** Who logged the step (a user id), shown when the family has more than one member */
  recorded_by?: string | null;
}

export interface MilkRowFields {
  kind: string;
  milk_type?: MilkType | null;
  milk_closed_at?: string | null;
  discard_by?: string | null;
  milk_events?: TraceEvent[] | null;
}

/** The batch's live (non-voided) steps, oldest first, in the shape the lifecycle rules take. */
export const liveEvents = (events: readonly TraceEvent[] | null | undefined): LifecycleEvent[] =>
  (events ?? []).flatMap((e) => (!e.voided_at && isMilkEventKind(e.kind) ? [{ kind: e.kind, at: new Date(e.at) }] : []));

/**
 * Today's Quick log hides milk that is finished, discarded or expired; open milk (fresh, thawed, warmed, leftover,
 * frozen) stays, and so does every non-milk row. "Expired" is the hard deadline. If the trace can't be read the row is
 * judged from its cached columns, and when even those are missing it stays visible rather than vanishing.
 */
export function isShownOnToday(row: MilkRowFields, now: Date, utcOffset?: string): boolean {
  if (row.kind !== "milk") return true;
  const events = liveEvents(row.milk_events);
  if (row.milk_type && events.length > 0) {
    try {
      const batch = deriveBatch(row.milk_type, events, utcOffset);
      return !isTerminalStatus(batch.status) && now.getTime() < batch.hardDeadline.getTime();
    } catch {
      // fall through to the cached columns
    }
  }
  if (row.milk_closed_at) return false;
  return !row.discard_by || now.getTime() < new Date(row.discard_by).getTime();
}

export interface MilkWatchLog {
  milk_closed_at: string | null;
  milk_location: string | null;
}

export type MilkWatchView<T extends MilkWatchLog> =
  | { kind: "error"; message: string }
  | { kind: "ok"; live: T[]; open: T[]; stash: T[]; recentlyClosed: T[] };

export const MILK_WATCH_ERROR = "Couldn't load Milk watch. Your milk notes are safe. Please reload the page.";

/**
 * The Milk watch card's state from one query result. A failed query is an error, never an empty list: "No open milk"
 * must only appear when the query worked and found nothing.
 */
export function milkWatchView<T extends MilkWatchLog>(
  result: { data: T[] | null; error: { message: string } | null }, now: Date,
): MilkWatchView<T> {
  if (result.error || result.data === null) return { kind: "error", message: MILK_WATCH_ERROR };
  const logs = result.data;
  const live = logs.filter((l) => !l.milk_closed_at);
  const recentlyClosed = logs
    .filter((l) => l.milk_closed_at && isRecentlyClosed(new Date(l.milk_closed_at), now))
    .sort((a, b) => new Date(b.milk_closed_at!).getTime() - new Date(a.milk_closed_at!).getTime());
  return {
    kind: "ok", live, recentlyClosed,
    // Freezer items stay out of the main list.
    stash: live.filter((l) => l.milk_location === "freezer"),
    open: live.filter((l) => l.milk_location !== "freezer"),
  };
}

/** Keys ("kind|time") of the steps a feed note created, so History can label them. */
export const feedStepKeys = (events: readonly TraceEvent[]): Set<string> =>
  new Set(events.filter((e) => e.note === "feed").map((e) => `${e.kind}|${new Date(e.at).getTime()}`));

export const stepKey = (step: { kind: string; at: Date }): string => `${step.kind}|${step.at.getTime()}`;
