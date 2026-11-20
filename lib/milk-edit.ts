// Editing a milk batch without rewriting history. Past events are never changed: a correction is appended (the field,
// its old and new value, who and when), and the current state is the original events with the corrections laid over them.
// This file is the pure part: deriving the effective events, validating an edit, and describing what it changes.
import {
  deriveBatch, effectiveStatus, milkStatusLabel, type DerivedBatch, type LifecycleEvent, type MilkEventKind,
} from "./milk-lifecycle.ts";
import { checkEditedStep, FUTURE_MESSAGE, nounFor, validateStepTime } from "./milk-step-time.ts";
import { discardByLabel } from "./milk-time.ts";
import type { MilkType } from "./milk.ts";

const MINUTE_MS = 60_000;
const floorMinute = (date: Date): number => Math.floor(date.getTime() / MINUTE_MS);

// ---- Corrections laid over events ----

export interface StoredEvent { id: string; kind: string; at: string; note?: string | null; voided_at?: string | null; seq?: number; recorded_by?: string | null }
export interface Correction {
  seq?: number; created_at?: string; created_by?: string | null;
  /** The event it corrects, or null for the batch's details (type, amount, unit, note) */
  target_event_id: string | null;
  changes: Record<string, { old: unknown; new: unknown }>;
}
export interface EffectiveEvent { id: string; kind: string; at: string; note: string | null; voided_at: null; editedFrom: string[]; recorded_by: string | null }

/** The live events in their original order, each with its latest corrected time and the times it used to have. */
export function effectiveEvents(events: readonly StoredEvent[], corrections: readonly Correction[]): EffectiveEvent[] {
  const bySeq = (a: { seq?: number }, b: { seq?: number }) => (a.seq ?? 0) - (b.seq ?? 0);
  const ordered = events.filter((e) => !e.voided_at).sort((a, b) => (a.seq !== undefined && b.seq !== undefined ? bySeq(a, b) : a.at.localeCompare(b.at)));
  const mine = [...corrections].sort(bySeq);
  return ordered.map((event) => {
    let at = event.at;
    const editedFrom: string[] = [];
    for (const c of mine) {
      if (c.target_event_id !== event.id || !c.changes.at) continue;
      editedFrom.push(String(c.changes.at.old));
      at = String(c.changes.at.new);
    }
    return { id: event.id, kind: event.kind, at, note: event.note ?? null, voided_at: null, editedFrom, recorded_by: event.recorded_by ?? null };
  });
}

const asLifecycle = (events: readonly EffectiveEvent[]): LifecycleEvent[] =>
  events.map((e) => ({ kind: e.kind as MilkEventKind, at: new Date(e.at) }));

// ---- Who may edit ----

/** Family members of the baby may edit (the database's row-level rule, stated once more for the UI). */
export const canEditMilk = ({ isMember }: { isMember: boolean }): boolean => isMember;

// ---- Amount ----

export const AMOUNT_UNITS = ["ml", "oz"] as const;
export type AmountUnit = (typeof AMOUNT_UNITS)[number];
export const AMOUNT_LIMITS: Record<AmountUnit, { min: number; max: number }> = { ml: { min: 1, max: 1000 }, oz: { min: 0.1, max: 35 } };
export const MAX_NOTE_LENGTH = 500;

/** Reads the amount fields: empty means no amount; otherwise a positive number within plausible limits and a unit. */
export function parseAmount(amountText: string, unit: string | null): { amount: number | null; unit: AmountUnit | null } {
  const text = amountText.trim().replace(",", ".");
  if (text === "") return { amount: null, unit: null };
  const amount = Number(text);
  if (!Number.isFinite(amount) || amount <= 0) throw new Error("Amount must be a number above zero.");
  if (!AMOUNT_UNITS.includes(unit as AmountUnit)) throw new Error("Choose ml or oz for the amount.");
  const { min, max } = AMOUNT_LIMITS[unit as AmountUnit];
  if (amount < min || amount > max) throw new Error(`Amount looks off. Enter between ${min} and ${max} ${unit}.`);
  return { amount: Math.round(amount * 10) / 10, unit: unit as AmountUnit };
}

/** A batch can't be reduced below what feeds already took from it. */
export function checkAmountAgainstFed(amount: number | null, fedTotal: number, unit: AmountUnit | null): string | null {
  if (amount === null || fedTotal <= 0 || amount >= fedTotal) return null;
  return `Feeds already used ${fedTotal} ${unit ?? ""} from this batch, so the amount can't go below that.`.replace("  ", " ");
}

// ---- Planning an edit ----

export interface BatchValues { type: MilkType; amount: number | null; unit: AmountUnit | null; note: string | null }
export interface StepShift { eventId: string; oldAt: string; newAt: string }
export interface EditPlan {
  /** Corrections to the batch's details (field: old and new) */
  changes: Record<string, { old: unknown; new: unknown }>;
  /** Corrections to step times */
  shifts: StepShift[];
  /** The batch as it will be after the edit */
  batch: DerivedBatch;
  /** What the database display columns become */
  details: BatchValues & { loggedAt: string };
  /** "This changes use-by to Tue 5:45 PM and the status to Expired", or null when use-by and status stay the same */
  impact: string | null;
  isChanged: boolean;
}
export type EditResult = { ok: true; plan: EditPlan } | { ok: false; message: string };

interface Context { now: Date; timeZone: string; utcOffset: string }

/** What an edit does to the use-by time and status, in one sentence, so it can be confirmed before saving. */
export function describeImpact(before: DerivedBatch | null, after: DerivedBatch, { now, timeZone }: Pick<Context, "now" | "timeZone">): string | null {
  if (!before) return null;
  const isStatusChanged = effectiveStatus(before, now) !== effectiveStatus(after, now);
  const isUseByChanged = before.discardBy.getTime() !== after.discardBy.getTime();
  const useBy = discardByLabel(after.discardBy, now, timeZone);
  const status = milkStatusLabel(effectiveStatus(after, now));
  if (isUseByChanged && isStatusChanged) return `This changes use-by to ${useBy} and the status to ${status}`;
  if (isUseByChanged) return `This changes use-by to ${useBy}`;
  if (isStatusChanged) return `This changes the status to ${status}`;
  return null;
}

const tryDerive = (type: MilkType, events: readonly LifecycleEvent[], utcOffset: string): { batch: DerivedBatch } | { error: string } => {
  try {
    return { batch: deriveBatch(type, events, utcOffset) };
  } catch (error) {
    return { error: error instanceof Error ? error.message : "That change doesn't fit this milk's history." };
  }
};

const clockOf = (iso: string, timeZone: string): string =>
  new Intl.DateTimeFormat("en-US", { timeZone, hour: "numeric", minute: "2-digit" }).format(new Date(iso));

/** Whether the steps, in their original order, are still in time order; names the step that would break it. */
function firstOutOfOrder(events: readonly EffectiveEvent[], type: MilkType, timeZone: string): string | null {
  for (let i = 1; i < events.length; i += 1) {
    if (floorMinute(new Date(events[i].at)) < floorMinute(new Date(events[i - 1].at))) {
      return `Must be before ${nounFor(events[i].kind as MilkEventKind, type)} at ${clockOf(events[i].at, timeZone)}`;
    }
  }
  return null;
}

/**
 * Validates and plans a batch edit: new details, and optionally a new time pumped. Moving the pumped time also moves the
 * steps made at that same moment (the storage chosen at creation), so they stay together. Throws nothing: a problem is
 * returned as a message naming the step or rule in the way.
 */
export function planBatchEdit({ events, current, next, nextPumpedAt, ctx, fedAmount = 0 }: {
  events: readonly EffectiveEvent[]; current: BatchValues; next: BatchValues; nextPumpedAt: Date | null; ctx: Context; fedAmount?: number;
}): EditResult {
  if (next.note && next.note.length > MAX_NOTE_LENGTH) return { ok: false, message: `Keep the note to ${MAX_NOTE_LENGTH} characters or fewer.` };
  const fedProblem = checkAmountAgainstFed(next.amount, fedAmount, next.unit);
  if (fedProblem) return { ok: false, message: fedProblem };

  const pumped = events.find((e) => e.kind === "pumped");
  if (!pumped) return { ok: false, message: "This milk's history couldn't be read." };
  const oldPumped = new Date(pumped.at);
  const isPumpedMoved = nextPumpedAt !== null && floorMinute(nextPumpedAt) !== floorMinute(oldPumped);

  let proposed: EffectiveEvent[] = [...events];
  const shifts: StepShift[] = [];
  if (isPumpedMoved && nextPumpedAt) {
    const check = validateStepTime({ at: nextPumpedAt, previous: null, now: ctx.now, timeZone: ctx.timeZone });
    if (!check.ok) return { ok: false, message: check.message };
    proposed = events.map((e) => {
      if (new Date(e.at).getTime() !== oldPumped.getTime()) return e;
      shifts.push({ eventId: e.id, oldAt: e.at, newAt: nextPumpedAt.toISOString() });
      return { ...e, at: nextPumpedAt.toISOString() };
    });
    const order = firstOutOfOrder(proposed, next.type, ctx.timeZone);
    if (order) return { ok: false, message: order };
  }

  const derived = tryDerive(next.type, asLifecycle(proposed), ctx.utcOffset);
  if ("error" in derived) {
    return { ok: false, message: next.type !== current.type ? `This milk can't become ${next.type}: ${derived.error}` : derived.error };
  }
  const before = tryDerive(current.type, asLifecycle(events), ctx.utcOffset);

  const changes: EditPlan["changes"] = {};
  if (next.type !== current.type) changes.type = { old: current.type, new: next.type };
  if (next.amount !== current.amount) changes.amount = { old: current.amount, new: next.amount };
  if (next.unit !== current.unit) changes.unit = { old: current.unit, new: next.unit };
  if ((next.note ?? null) !== (current.note ?? null)) changes.note = { old: current.note, new: next.note };

  return {
    ok: true,
    plan: {
      changes, shifts, batch: derived.batch,
      details: { ...next, loggedAt: (isPumpedMoved && nextPumpedAt ? nextPumpedAt : oldPumped).toISOString() },
      impact: describeImpact("batch" in before ? before.batch : null, derived.batch, ctx),
      isChanged: Object.keys(changes).length > 0 || shifts.length > 0,
    },
  };
}

export const FEED_STEP_MESSAGE = "This step comes from a feed note. Change the feed's time instead.";

/** Plans a time change for one step (not the pumped time, which is part of the batch edit). */
export function planStepEdit({ events, eventId, newAt, type, ctx }: {
  events: readonly EffectiveEvent[]; eventId: string; newAt: Date; type: MilkType; ctx: Context;
}): EditResult {
  const index = events.findIndex((e) => e.id === eventId);
  if (index < 0) return { ok: false, message: "This step no longer exists." };
  const event = events[index];
  if (event.kind === "pumped") return { ok: false, message: "Change the time pumped from Edit batch." };
  if (event.note === "feed") return { ok: false, message: FEED_STEP_MESSAGE };
  const lifecycle = asLifecycle(events);
  const check = checkEditedStep(lifecycle, index, newAt, { now: ctx.now, timeZone: ctx.timeZone });
  if (!check.ok) return { ok: false, message: check.message };

  const proposed = events.map((e, i) => (i === index ? { ...e, at: newAt.toISOString() } : e));
  const derived = tryDerive(type, asLifecycle(proposed), ctx.utcOffset);
  if ("error" in derived) return { ok: false, message: derived.error };
  const before = tryDerive(type, lifecycle, ctx.utcOffset);
  const shifts = floorMinute(newAt) === floorMinute(new Date(event.at)) ? [] : [{ eventId, oldAt: event.at, newAt: newAt.toISOString() }];
  return {
    ok: true,
    plan: {
      changes: {}, shifts, batch: derived.batch,
      details: { type, amount: null, unit: null, note: null, loggedAt: events.find((e) => e.kind === "pumped")?.at ?? event.at },
      impact: describeImpact("batch" in before ? before.batch : null, derived.batch, ctx),
      isChanged: shifts.length > 0,
    },
  };
}

/** Replaces each row's embedded events with their corrected ones, so every reader sees the same times. */
export function withEffectiveTrace<T extends { milk_events?: unknown; milk_corrections?: unknown }>(rows: readonly T[]): T[] {
  return rows.map((row) => (row.milk_events
    ? ({ ...row, milk_events: effectiveEvents(row.milk_events as StoredEvent[], (row.milk_corrections ?? []) as Correction[]) } as T)
    : row));
}

/** The embedded select that brings a batch's events and corrections together. */
export const MILK_TRACE_SELECT = "milk_events!milk_id(id,kind,at,note,voided_at,seq,recorded_by), milk_corrections!milk_id(target_event_id,changes,seq,created_at)";

const FIELD_LABEL: Record<string, string> = { type: "Type", amount: "Amount", unit: "Unit", note: "Note" };
const show = (value: unknown): string => (value === null || value === undefined || value === "" ? "none" : String(value));

/** One line per changed field of a batch-level correction: "Amount: 100 → 120". */
export function describeCorrection(correction: Correction): string[] {
  return Object.entries(correction.changes).map(([field, change]) => `${FIELD_LABEL[field] ?? field}: ${show(change.old)} → ${show(change.new)}`);
}

export { FUTURE_MESSAGE };
