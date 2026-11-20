// The time rules for a milk step, one definition for the pickers, the server actions and the tests: a step can't be
// earlier than the step before it (equal is fine), and nothing can be in the future (one minute of clock skew is
// tolerated). Times are compared to the minute, since a datetime-local picker has no seconds.
import { FUTURE_SKEW_MS } from "./milk-time.ts";
import { MILK_ACTION_LABEL, type LifecycleEvent, type MilkEventKind } from "./milk-lifecycle.ts";

const MINUTE_MS = 60_000;
const floorMinute = (date: Date): number => Math.floor(date.getTime() / MINUTE_MS);

/** How a step is named in "Must be after Fridge at 9:00 PM". */
export const EVENT_NOUN: Record<MilkEventKind, string> = {
  pumped: "Pumped", moved_fridge: "Fridge", moved_freezer: "Freezer", thawed_fridge: "Thawed in fridge", thawed_room: "Thawed at room temp",
  warmed: "Warmed", leftover: "Leftover", finished: "Finished", discarded: "Discarded",
};
export const nounFor = (kind: MilkEventKind, type: "breast" | "formula" = "breast"): string =>
  kind === "pumped" && type === "formula" ? "Prepared" : EVENT_NOUN[kind];

export const FUTURE_MESSAGE = "Can't be in the future";
export type StepTimeProblem = "before_previous" | "future";

const clock = (date: Date, timeZone: string): string =>
  new Intl.DateTimeFormat("en-US", { timeZone, hour: "numeric", minute: "2-digit" }).format(date);

/** "9:00 PM" for a "YYYY-MM-DDTHH:mm" local value. */
export function clockFromLocal(local: string): string {
  const [hours, minutes] = local.slice(11, 16).split(":").map(Number);
  return `${hours % 12 === 0 ? 12 : hours % 12}:${String(minutes).padStart(2, "0")} ${hours >= 12 ? "PM" : "AM"}`;
}

export interface PreviousStep { kind: MilkEventKind; at: Date; type?: "breast" | "formula" }

export const beforePreviousMessage = (noun: string, timeText: string): string => `Must be after ${noun} at ${timeText}`;

export type StepTimeCheck = { ok: true } | { ok: false; problem: StepTimeProblem; message: string };

/** The server's check: not in the future, and not earlier than the previous step (to the minute). */
export function validateStepTime({ at, previous, now, timeZone }: {
  at: Date; previous: PreviousStep | null; now: Date; timeZone: string;
}): StepTimeCheck {
  if (at.getTime() > now.getTime() + FUTURE_SKEW_MS) return { ok: false, problem: "future", message: FUTURE_MESSAGE };
  if (previous && floorMinute(at) < floorMinute(previous.at)) {
    return { ok: false, problem: "before_previous", message: beforePreviousMessage(nounFor(previous.kind, previous.type), clock(previous.at, timeZone)) };
  }
  return { ok: true };
}

/**
 * A pick in the same minute as the previous step but a few seconds earlier (the previous step has seconds, the picker
 * doesn't) counts as equal: it is moved to the previous step's exact time instead of being refused.
 */
export function normalizeStepTime(at: Date, previous: PreviousStep | null): Date {
  if (previous && at.getTime() < previous.at.getTime() && floorMinute(at) === floorMinute(previous.at)) return previous.at;
  return at;
}

/** The picker's allowed range: from the previous step's time (none for the first) to now. */
export function stepRange(events: readonly LifecycleEvent[], now: Date): { min: Date | null; max: Date } {
  const last = events.reduce<Date | null>((latest, e) => (latest === null || e.at.getTime() > latest.getTime() ? e.at : latest), null);
  return { min: last, max: now };
}

// ---- The picker, in local "YYYY-MM-DDTHH:mm" strings (which compare correctly as text) ----

export interface LocalMin { local: string; label: string }

/** The inline error under a picker, or null when the value is in range. */
export function localRangeError(value: string, { min, maxLocal }: { min: LocalMin | null; maxLocal: string }): string | null {
  if (!value) return null;
  if (maxLocal && value > maxLocal) return FUTURE_MESSAGE;
  if (min && value < min.local) return beforePreviousMessage(min.label, clockFromLocal(min.local));
  return null;
}

/** Whether the picked value is just "now": the minute it was last set to. Untouched pickers act immediately. */
export const isSameMinute = (a: string, b: string): boolean => a.slice(0, 16) === b.slice(0, 16);

/** The one-line confirm for a step at a chosen time: "Freeze at 9:00 PM?". */
export const confirmStepText = (kind: Exclude<MilkEventKind, "pumped">, local: string): string =>
  `${MILK_ACTION_LABEL[kind]} at ${clockFromLocal(local)}?`;

// ---- Editing an earlier step ----

/**
 * Checks a new time for the step at `index` against its neighbours, so a later step can never end up before an earlier one.
 * (Steps aren't editable in the app today; undo removes only the last step. This is the rule if that changes.)
 */
export function checkEditedStep(
  events: readonly LifecycleEvent[], index: number, newAt: Date, { now, timeZone }: { now: Date; timeZone: string },
): StepTimeCheck {
  const previous = index > 0 ? { kind: events[index - 1].kind, at: events[index - 1].at } : null;
  const basic = validateStepTime({ at: newAt, previous, now, timeZone });
  if (!basic.ok) return basic;
  const next = events[index + 1];
  if (next && floorMinute(newAt) > floorMinute(next.at)) {
    return { ok: false, problem: "before_previous", message: `Must be before ${EVENT_NOUN[next.kind]} at ${clock(next.at, timeZone)}` };
  }
  return { ok: true };
}
