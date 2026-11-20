// Milk lifecycle. A batch's status and discard-by are DERIVED by folding its append-only events through the
// rules, never edited. Pure (no DB, no clock): callers pass `now`. Every deadline comes from computeDiscardBy in
// lib/milk.ts, so the CDC/AAP windows live in exactly one place.
import {
  BREAST_FREEZER_ACCEPTABLE_MAX_MONTHS, addCalendarMonths, computeDiscardBy,
  type MilkLocation, type MilkState, type MilkThawMethod, type MilkType,
} from "./milk.ts";
import { assertNotFuture, discardByLabel } from "./milk-time.ts";

export const MILK_EVENT_KINDS = [
  "pumped", "moved_fridge", "moved_freezer", "thawed_fridge", "thawed_room", "warmed", "leftover", "finished", "discarded",
] as const;
export type MilkEventKind = (typeof MILK_EVENT_KINDS)[number];

export const MILK_BATCH_STATUSES = [
  "room", "fridge", "freezer", "thawed_fridge", "thawed_room", "warmed", "leftover", "finished", "discarded",
] as const;
export type MilkBatchStatus = (typeof MILK_BATCH_STATUSES)[number];
export type LiveStatus = Exclude<MilkBatchStatus, "finished" | "discarded">;
export type TerminalStatus = "finished" | "discarded";

export const isTerminalStatus = (status: MilkBatchStatus): status is TerminalStatus =>
  status === "finished" || status === "discarded";

export const isMilkEventKind = (value: unknown): value is MilkEventKind =>
  typeof value === "string" && (MILK_EVENT_KINDS as readonly string[]).includes(value);

/**
 * The ONE transition table: which step may follow each live status. Nothing leads back to the freezer from
 * thawed, warmed or leftover milk; leftover can only be used up or discarded; frozen milk must be thawed first.
 * The UI offers exactly these and the server actions enforce them.
 */
export const NEXT_KINDS: Record<LiveStatus, readonly MilkEventKind[]> = {
  room: ["moved_fridge", "moved_freezer", "warmed", "leftover", "finished", "discarded"],
  fridge: ["moved_freezer", "warmed", "leftover", "finished", "discarded"],
  freezer: ["thawed_fridge", "thawed_room", "discarded"],
  thawed_fridge: ["warmed", "leftover", "finished", "discarded"],
  thawed_room: ["warmed", "leftover", "finished", "discarded"],
  warmed: ["leftover", "finished", "discarded"],
  leftover: ["finished", "discarded"],
};

/** Prepared formula is never frozen or thawed. */
const FORMULA_BLOCKED: ReadonlySet<MilkEventKind> = new Set(["moved_freezer", "thawed_fridge", "thawed_room"]);

export interface LifecycleEvent { kind: MilkEventKind; at: Date }
export interface DerivedStep { kind: MilkEventKind; at: Date; discardBy: Date }

export interface DerivedBatch {
  status: MilkBatchStatus;
  /** The status before any terminal step; the cached milk_state/location columns describe this one. */
  liveStatus: LiveStatus;
  /** The "discard by" (frozen milk: "best by", 6 months). This is what is cached and what notifications read. */
  discardBy: Date;
  /**
   * When the milk actually expires. Same as discardBy everywhere except the freezer, where milk past its 6-month
   * best-by can still be thawed (with a quality warning) until 12 months frozen.
   */
  hardDeadline: Date;
  pumpedAt: Date;
  steps: DerivedStep[];
  /** Time of the finished/discarded step, when terminal */
  closedAt: Date | null;
}

const DEFAULT_OFFSET = "+08:00";

const EXPIRED_MESSAGE = "This milk has expired. The only option is to discard it.";
const FRIDGE_TOO_LATE_MESSAGE = "The room-temperature time has passed, so this milk can't go in the fridge. Discard it.";

export const MILK_ACTION_LABEL: Record<Exclude<MilkEventKind, "pumped">, string> = {
  moved_fridge: "Move to fridge",
  moved_freezer: "Freeze",
  thawed_fridge: "Thaw in fridge",
  thawed_room: "Thaw at room temp",
  warmed: "Warm",
  leftover: "Leftover",
  finished: "Finished",
  discarded: "Discarded",
};

const STEP_TEXT: Record<MilkEventKind, string> = {
  pumped: "Pumped, room temp",
  moved_fridge: "Moved to fridge",
  moved_freezer: "Frozen",
  thawed_fridge: "Thawed in fridge",
  thawed_room: "Thawed at room temp",
  warmed: "Warmed",
  leftover: "Leftover",
  finished: "Finished",
  discarded: "Discarded",
};

/** History wording: "Pumped, room temp" (breast) or "Prepared, room temp" (formula). */
export const stepText = (type: MilkType, kind: MilkEventKind): string =>
  kind === "pumped" && type === "formula" ? "Prepared, room temp" : STEP_TEXT[kind];

const STATUS_LABEL: Record<MilkBatchStatus | "expired", string> = {
  room: "Room temp", fridge: "In fridge", freezer: "Frozen", thawed_fridge: "Thawed (fridge)", thawed_room: "Thawed (room)",
  warmed: "Warmed", leftover: "Leftover", finished: "Finished", discarded: "Discarded", expired: "Expired",
};
export const milkStatusLabel = (status: MilkBatchStatus | "expired"): string => STATUS_LABEL[status];

/** The status as shown to people: a live batch past its hard deadline reads "expired". */
export function effectiveStatus(batch: DerivedBatch, now: Date): MilkBatchStatus | "expired" {
  if (isTerminalStatus(batch.status)) return batch.status;
  return now.getTime() >= batch.hardDeadline.getTime() ? "expired" : batch.status;
}

/** Frozen milk between its 6-month best-by and 12 months: still usable after checking, so not expired. */
export function isPastBestBy(batch: DerivedBatch, now: Date): boolean {
  return !isTerminalStatus(batch.status) && batch.liveStatus === "freezer"
    && now.getTime() >= batch.discardBy.getTime() && now.getTime() < batch.hardDeadline.getTime();
}

/** Finished and discarded batches stay visible (with Undo) for this long. */
export const RECENTLY_CLOSED_MS = 24 * 60 * 60 * 1000;

/** True while less than 24 hours have passed since the batch was closed; at exactly 24h it drops off. */
export const isRecentlyClosed = (closedAt: Date, now: Date): boolean =>
  now.getTime() - closedAt.getTime() < RECENTLY_CLOSED_MS;

/** Closed batches with a closed time after this instant are still shown. */
export const recentlyClosedCutoff = (now: Date): Date => new Date(now.getTime() - RECENTLY_CLOSED_MS);

const STATUS_AFTER: Record<Exclude<MilkEventKind, "pumped" | "finished" | "discarded">, LiveStatus> = {
  moved_fridge: "fridge", moved_freezer: "freezer", thawed_fridge: "thawed_fridge", thawed_room: "thawed_room",
  warmed: "warmed", leftover: "leftover",
};

function nextDeadline(type: MilkType, current: DerivedBatch, event: LifecycleEvent, utcOffset: string): Date {
  const { kind, at } = event;
  const rule = (state: MilkState, location: MilkLocation | null, clockStart: Date, thawMethod?: MilkThawMethod) =>
    computeDiscardBy({ type, state, location, thawMethod, clockStart, utcOffset });
  switch (kind) {
    case "moved_fridge": return rule("fresh", "fridge", current.pumpedAt); // counted from the PUMP time
    case "moved_freezer": return rule("fresh", "freezer", at);
    case "thawed_fridge": return rule("thawed", null, at, "fridge");
    case "thawed_room": return rule("thawed", null, at, "room");
    // Warming never extends an earlier deadline.
    case "warmed": return new Date(Math.min(current.discardBy.getTime(), rule("warmed", null, at).getTime()));
    // Leftover: the leftover time plus the window, but never later than the deadline it already had.
    case "leftover": return new Date(Math.min(current.discardBy.getTime(), rule("leftover", null, at).getTime()));
    default: return current.discardBy;
  }
}

/** Adds one event to a batch (null means no events yet). Throws a person-readable Error when it isn't allowed. */
export function applyEvent(type: MilkType, current: DerivedBatch | null, event: LifecycleEvent, utcOffset: string = DEFAULT_OFFSET): DerivedBatch {
  if (current === null) {
    if (event.kind !== "pumped") throw new Error("A milk batch starts with a pumped step.");
    const discardBy = computeDiscardBy({ type, state: "fresh", location: "room", clockStart: event.at, utcOffset });
    return {
      status: "room", liveStatus: "room", discardBy, hardDeadline: discardBy, pumpedAt: event.at, closedAt: null,
      steps: [{ kind: "pumped", at: event.at, discardBy }],
    };
  }
  if (event.kind === "pumped") throw new Error("This batch was already pumped.");
  if (isTerminalStatus(current.status)) throw new Error("This milk is already finished or discarded.");

  const previous = current.steps[current.steps.length - 1];
  if (event.at.getTime() < previous.at.getTime()) throw new Error("That time is earlier than the previous step.");

  const isAllowed = NEXT_KINDS[current.liveStatus].includes(event.kind) && !(type === "formula" && FORMULA_BLOCKED.has(event.kind));
  if (!isAllowed) throw new Error(`That step isn't possible for ${milkStatusLabel(current.status).toLowerCase()} milk.`);

  // Past the hard deadline the only step left is discarding. (Frozen milk past 6 months is not expired yet.)
  if (event.at.getTime() >= current.hardDeadline.getTime() && event.kind !== "discarded") {
    throw new Error(event.kind === "moved_fridge" ? FRIDGE_TOO_LATE_MESSAGE : EXPIRED_MESSAGE);
  }

  const discardBy = nextDeadline(type, current, event, utcOffset);
  const isTerminal = event.kind === "finished" || event.kind === "discarded";
  const nextLive = isTerminal ? current.liveStatus : STATUS_AFTER[event.kind as keyof typeof STATUS_AFTER];
  const hardDeadline = event.kind === "moved_freezer"
    ? addCalendarMonths(event.at, BREAST_FREEZER_ACCEPTABLE_MAX_MONTHS, utcOffset)
    : isTerminal ? current.hardDeadline : discardBy;
  return {
    status: isTerminal ? (event.kind as TerminalStatus) : nextLive,
    liveStatus: nextLive,
    discardBy, hardDeadline, pumpedAt: current.pumpedAt,
    closedAt: isTerminal ? event.at : null,
    steps: [...current.steps, { kind: event.kind, at: event.at, discardBy }],
  };
}

/** Folds the (non-voided, already ordered) events into the batch's current state. Throws on an invalid history. */
export function deriveBatch(type: MilkType, events: readonly LifecycleEvent[], utcOffset: string = DEFAULT_OFFSET): DerivedBatch {
  let batch: DerivedBatch | null = null;
  for (const event of events) batch = applyEvent(type, batch, event, utcOffset);
  if (!batch) throw new Error("A milk batch has no events.");
  return batch;
}

/**
 * Validates a NEW event against the existing history and the clock: not in the future (one minute of skew),
 * not earlier than the previous step, and allowed by the transition table. Returns the resulting batch.
 */
export function validateNewEvent(
  type: MilkType, existing: readonly LifecycleEvent[], event: LifecycleEvent, now: Date, utcOffset: string = DEFAULT_OFFSET,
): DerivedBatch {
  assertNotFuture(event.at, now);
  return applyEvent(type, deriveBatch(type, existing, utcOffset), event, utcOffset);
}

/** The steps offered right now: none when terminal, only Discarded once expired, otherwise the transition table. */
export function allowedNext(type: MilkType, batch: DerivedBatch, now: Date): MilkEventKind[] {
  if (isTerminalStatus(batch.status)) return [];
  if (now.getTime() >= batch.hardDeadline.getTime()) return ["discarded"];
  return NEXT_KINDS[batch.liveStatus].filter((kind) => !(type === "formula" && FORMULA_BLOCKED.has(kind)));
}

const LIVE_COLUMNS: Record<LiveStatus, { state: MilkState; location: MilkLocation | null; thawMethod: MilkThawMethod | null }> = {
  room: { state: "fresh", location: "room", thawMethod: null },
  fridge: { state: "fresh", location: "fridge", thawMethod: null },
  freezer: { state: "fresh", location: "freezer", thawMethod: null },
  thawed_fridge: { state: "thawed", location: null, thawMethod: "fridge" },
  thawed_room: { state: "thawed", location: null, thawMethod: "room" },
  warmed: { state: "warmed", location: null, thawMethod: null },
  leftover: { state: "leftover", location: null, thawMethod: null },
};

/**
 * The cached columns on the batch row, written in the same transaction as every event. Keeping milk_state,
 * milk_location, discard_by and milk_closed_at in step is what lets the notifications and the Quick notes rows
 * keep reading them unchanged.
 */
export function cacheColumns(batch: DerivedBatch) {
  const live = LIVE_COLUMNS[batch.liveStatus];
  return {
    status: batch.status,
    discard_by: batch.discardBy.toISOString(),
    state: live.state,
    location: live.location,
    thaw_method: live.thawMethod,
    closed_at: batch.closedAt ? batch.closedAt.toISOString() : null,
    closed_reason: isTerminalStatus(batch.status) ? batch.status : null,
  };
}

/** One History line: "10:45 AM Pumped, room temp, discard by 2:45 PM" (no deadline once finished or discarded). */
export function describeStepLine(type: MilkType, step: DerivedStep, now: Date, timeZone: string): string {
  const when = discardByLabel(step.at, now, timeZone);
  const isTerminal = step.kind === "finished" || step.kind === "discarded";
  const label = step.kind === "moved_freezer" ? "best by" : "discard by";
  const deadline = isTerminal ? "" : `, ${label} ${discardByLabel(step.discardBy, now, timeZone)}`;
  return `${when} ${stepText(type, step.kind)}${deadline}`;
}
