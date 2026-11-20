// Optional milk on a feed note. Pure: every rule here is the existing milk lifecycle, applied at the FEED's time.
import {
  applyEvent, cacheColumns, deriveBatch, isTerminalStatus, milkStatusLabel, validateNewEvent,
  type DerivedBatch, type LifecycleEvent,
} from "./milk-lifecycle.ts";
import { assertNotFuture } from "./milk-time.ts";
import { milkTypeLabel, type MilkType } from "./milk.ts";

export type FeedMilkOutcome = "finished" | "leftover";
export const FEED_MILK_OUTCOMES: readonly FeedMilkOutcome[] = ["finished", "leftover"];
export const isFeedMilkOutcome = (value: unknown): value is FeedMilkOutcome =>
  typeof value === "string" && (FEED_MILK_OUTCOMES as readonly string[]).includes(value);

export interface FeedBatch { id: string; type: MilkType; events: readonly LifecycleEvent[] }
export interface EligibleBatch { id: string; type: MilkType; batch: DerivedBatch }

/**
 * Batches a feed at `feedAt` can use: not finished, not discarded, not expired at that time (hard deadline), and not
 * already moved on past that time. Soonest discard-by first, so the oldest milk is used first and nothing is wasted.
 * A batch whose history can't be read is left out.
 */
export function eligibleBatches(batches: readonly FeedBatch[], feedAt: Date, utcOffset?: string): EligibleBatch[] {
  const eligible: EligibleBatch[] = [];
  for (const { id, type, events } of batches) {
    try {
      const batch = deriveBatch(type, events, utcOffset);
      const last = batch.steps[batch.steps.length - 1];
      if (isTerminalStatus(batch.status)) continue;
      if (feedAt.getTime() >= batch.hardDeadline.getTime() || feedAt.getTime() < last.at.getTime()) continue;
      eligible.push({ id, type, batch });
    } catch {
      continue;
    }
  }
  return eligible.sort((a, b) => a.batch.discardBy.getTime() - b.batch.discardBy.getTime());
}

/** Finished or leftover, at the feed's time, on an existing batch. Throws a clear message when the rules refuse. */
export function planFeedMilk(
  type: MilkType, existing: readonly LifecycleEvent[], outcome: FeedMilkOutcome, feedAt: Date, now: Date, utcOffset?: string,
): DerivedBatch {
  return validateNewEvent(type, existing, { kind: outcome, at: feedAt }, now, utcOffset);
}

/**
 * A new batch plus the feed's outcome, validated as one unit (pumped time not in the future, feed not before the
 * pump, formula never frozen). Nothing is written until the whole plan passes, so a failure leaves no orphan batch.
 */
export function planNewMilkWithFeed(input: {
  type: MilkType; location: "room" | "fridge" | "freezer"; pumpedAt: Date; outcome: FeedMilkOutcome;
  feedAt: Date; now: Date; utcOffset?: string;
}): { events: LifecycleEvent[]; batch: DerivedBatch } {
  const { type, location, pumpedAt, outcome, feedAt, now, utcOffset } = input;
  assertNotFuture(pumpedAt, now);
  assertNotFuture(feedAt, now);
  const start: LifecycleEvent[] = [{ kind: "pumped", at: pumpedAt }];
  if (location === "fridge") start.push({ kind: "moved_fridge", at: pumpedAt });
  if (location === "freezer") start.push({ kind: "moved_freezer", at: pumpedAt });
  const events = [...start, { kind: outcome, at: feedAt } as LifecycleEvent];
  let batch: DerivedBatch | null = null;
  for (const event of events) batch = applyEvent(type, batch, event, utcOffset);
  return { events, batch: batch! };
}

/** The feed's link can be removed (or the feed deleted) only while its milk event is still the batch's last one. */
export const canUnlinkFeedMilk = (liveEventIds: readonly string[], linkedEventId: string | null): boolean =>
  linkedEventId === null || liveEventIds[liveEventIds.length - 1] === linkedEventId;

export const LATER_EVENTS_MESSAGE =
  "This milk has later steps, so it can't be changed from the feed. Undo those steps on Milk watch first.";

/** The batch's cached columns after the feed's event is removed (the last event dropped). */
export const cacheWithoutLast = (type: MilkType, events: readonly LifecycleEvent[], utcOffset?: string) =>
  cacheColumns(deriveBatch(type, events.slice(0, -1), utcOffset));

/** "Breast milk, leftover" for the feed row chip. */
export const feedMilkSummary = (type: MilkType, outcome: FeedMilkOutcome): string =>
  `${milkTypeLabel(type)}, ${outcome === "leftover" ? milkStatusLabel("leftover").toLowerCase() : "finished"}`;

export type FeedMilkChange =
  | { mode: "untouched" }
  | { mode: "none" }
  | { mode: "batch"; batchId: string; outcome: FeedMilkOutcome }
  | { mode: "new"; type: MilkType; location: "room" | "fridge" | "freezer"; pumpedLocal: string; outcome: FeedMilkOutcome };

const NEW_MILK_LOCATIONS = ["room", "fridge", "freezer"] as const;

/**
 * Reads the picker's fields. A form without them (or with "keep") is `untouched`, so a feed saved without opening the
 * milk row behaves exactly as before. Throws a readable message for a half-filled choice.
 */
export function parseFeedMilkForm(get: (name: string) => string | null): FeedMilkChange {
  if (get("milk_field") !== "1") return { mode: "untouched" };
  const choice = get("milk_choice") ?? "keep";
  if (choice === "keep") return { mode: "untouched" };
  if (choice === "none") return { mode: "none" };
  const outcome = get("milk_outcome") ?? "finished";
  if (!isFeedMilkOutcome(outcome)) throw new Error("Choose Finished or Leftover for the milk.");
  if (choice.startsWith("batch:")) return { mode: "batch", batchId: choice.slice("batch:".length), outcome };
  if (choice !== "new") throw new Error("Choose which milk was used.");
  const type = get("new_milk_type");
  if (type !== "breast" && type !== "formula") throw new Error("Choose breast milk or formula for the new milk.");
  const location = get("new_milk_location") ?? "room";
  if (!(NEW_MILK_LOCATIONS as readonly string[]).includes(location)) throw new Error("Choose where the new milk is kept.");
  const pumpedLocal = get("new_milk_pumped_at");
  if (!pumpedLocal) throw new Error("Enter when the new milk was pumped.");
  return { mode: "new", type, location: location as (typeof NEW_MILK_LOCATIONS)[number], pumpedLocal, outcome };
}

/** One row of the "Milk used" list (already formatted, safe to send to the browser). */
/** `lastAt` and `lastLabel` are the batch's last step: the earliest time a feed from it may have. */
export interface FeedMilkOption { id: string; label: string; detail: string; lastAt: string; lastLabel: string }

/** Shown when deleting a milk batch that feed notes still point at: the delete is refused rather than leaving dangling links. */
export const milkInUseMessage = (feedCount: number): string =>
  `This milk was used on ${feedCount === 1 ? "a feed note" : `${feedCount} feed notes`}. Remove it from ${feedCount === 1 ? "that feed" : "those feeds"} first, then delete it.`;
