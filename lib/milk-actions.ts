// The "What happened?" actions of a milk batch and its history timeline. Pure: which actions are offered comes from the
// lifecycle's transition table, and every hint is built from the same rule data (milk.ts), never typed a second time.
import { MILK_ACTION_LABEL, stepText, type DerivedStep, type MilkEventKind } from "./milk-lifecycle.ts";
import { BREAST_FREEZER_BEST_MONTHS, DISCARD_AFTER_MS, type MilkType } from "./milk.ts";
import { clockFromLocal, confirmStepText } from "./milk-step-time.ts";
import { discardByLabel } from "./milk-time.ts";

export type ActionKind = Exclude<MilkEventKind, "pumped">;
export type ActionGroupId = "store" | "feed" | "done";
export type ActionIcon = "fridge" | "snow" | "drop" | "flame" | "bottle" | "check" | "trash";

export const GROUP_LABEL: Record<ActionGroupId, string> = { store: "Store", feed: "Feed", done: "Done" };
const GROUP_ORDER: readonly ActionGroupId[] = ["store", "feed", "done"];

const GROUP_OF: Record<ActionKind, ActionGroupId> = {
  moved_fridge: "store", moved_freezer: "store", thawed_fridge: "store", thawed_room: "store",
  warmed: "feed", leftover: "feed", finished: "done", discarded: "done",
};
const KIND_ORDER: readonly ActionKind[] = ["moved_fridge", "moved_freezer", "thawed_fridge", "thawed_room", "warmed", "leftover", "finished", "discarded"];

export const ACTION_ICON: Record<ActionKind, ActionIcon> = {
  moved_fridge: "fridge", moved_freezer: "snow", thawed_fridge: "drop", thawed_room: "drop",
  warmed: "flame", leftover: "bottle", finished: "check", discarded: "trash",
};

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;
/** "4 days", "24 hours", "2 hours", "1 hour" */
function duration(ms: number): string {
  const unit = ms >= 2 * DAY_MS && ms % DAY_MS === 0 ? { size: DAY_MS, name: "day" } : { size: HOUR_MS, name: "hour" };
  const count = ms / unit.size;
  return `${count} ${unit.name}${count === 1 ? "" : "s"}`;
}

/** The muted line under an action: how long the milk keeps after it, from the lifecycle's own windows. */
export function actionHint(kind: ActionKind, type: MilkType): string {
  const rules = DISCARD_AFTER_MS[type];
  const breast = DISCARD_AFTER_MS.breast;
  switch (kind) {
    case "moved_fridge": return `Keeps up to ${duration(rules.freshFridge)}`;
    case "moved_freezer": return `Best within ${BREAST_FREEZER_BEST_MONTHS} months`;
    case "thawed_fridge": return `Use within ${duration(breast.thawedFridge)}`;
    case "thawed_room": return `Use within ${duration(breast.thawedRoom)}`;
    case "warmed": return `Use within ${duration(rules.warmed)}`;
    case "leftover": return `Use within ${duration(rules.leftover)} of the feed`;
    case "finished": return "All of it was used";
    case "discarded": return "Thrown away";
  }
}

export interface MilkAction { kind: ActionKind; label: string; hint: string; icon: ActionIcon }
export interface ActionGroup { id: ActionGroupId; label: string; actions: MilkAction[] }

/** The valid steps, grouped Store, Feed, Done in that order (empty groups left out). Never an action that can't apply. */
export function groupActions(allowed: readonly MilkEventKind[], type: MilkType): ActionGroup[] {
  const offered = KIND_ORDER.filter((kind) => allowed.includes(kind));
  return GROUP_ORDER.flatMap((id) => {
    const actions = offered.filter((kind) => GROUP_OF[kind] === id)
      .map((kind): MilkAction => ({ kind, label: MILK_ACTION_LABEL[kind], hint: actionHint(kind, type), icon: ACTION_ICON[kind] }));
    return actions.length ? [{ id, label: GROUP_LABEL[id], actions }] : [];
  });
}

// ---- Confirm rules ----

export interface Confirmation { isRequired: boolean; question: string | null }

export const DISCARD_GOOD_QUESTION = "Discard milk that is still good?";
export const FINISH_QUESTION = "Mark all of it as used?";

/**
 * When a tap asks first: always when a time was picked ("Freeze at 9:00 PM?"); and Finished or Discarded while the milk
 * still has time left. Once the milk has expired, or for any other step at "now", the tap acts at once.
 */
export function confirmFor({ kind, isTimeEdited, hasTimeLeft, local }: {
  kind: ActionKind; isTimeEdited: boolean; hasTimeLeft: boolean; local: string | null;
}): Confirmation {
  if (isTimeEdited && local) return { isRequired: true, question: confirmStepText(kind, local) };
  if (hasTimeLeft && kind === "discarded") return { isRequired: true, question: DISCARD_GOOD_QUESTION };
  if (hasTimeLeft && kind === "finished") return { isRequired: true, question: FINISH_QUESTION };
  return { isRequired: false, question: null };
}

/** The time row: "Now" until a time is picked, then "Today 9:20 PM" or "Yesterday 11:50 PM" or "Nov 18, 8:00 AM". */
export function whenText(valueLocal: string | null, nowLocal: string, isEdited: boolean): string {
  if (!isEdited || !valueLocal) return "Now";
  const day = valueLocal.slice(0, 10);
  const clock = clockFromLocal(valueLocal);
  const today = nowLocal.slice(0, 10);
  if (day === today) return `Today ${clock}`;
  const yesterday = new Date(Date.UTC(+today.slice(0, 4), +today.slice(5, 7) - 1, +today.slice(8, 10) - 1)).toISOString().slice(0, 10);
  if (day === yesterday) return `Yesterday ${clock}`;
  const date = new Date(`${day}T00:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", month: "short", day: "numeric" });
  return `${date}, ${clock}`;
}

// ---- The history timeline ----

const SHORT_LABEL: Record<MilkEventKind, string> = {
  pumped: "Pumped", moved_fridge: "Moved to fridge", moved_freezer: "Frozen", thawed_fridge: "Thawed in fridge", thawed_room: "Thawed at room temp",
  warmed: "Warmed", leftover: "Leftover", finished: "Finished", discarded: "Discarded",
};
const PLACE: Partial<Record<MilkEventKind, string>> = { pumped: "Room temp", moved_fridge: "Fridge", moved_freezer: "Freezer" };

export interface StepExtra { editedFrom?: string[]; fromFeed?: boolean; by?: string | null }
export interface TimelineItem {
  key: string; time: string; label: string; place: string | null;
  /** "Discard by Tomorrow 12:30 AM" (nothing once finished or discarded) */
  deadline: string | null;
  isCurrent: boolean; isEdited: boolean; editedFrom: string | null; fromFeed: boolean;
  /** Who logged it; only set when the family has more than one member */
  by: string | null;
}

/** One item per step, oldest first, the last one marked current. */
export function timelineItems({ type, steps, extras, now, timeZone }: {
  type: MilkType; steps: readonly DerivedStep[]; extras: readonly StepExtra[]; now: Date; timeZone: string;
}): TimelineItem[] {
  return steps.map((step, index) => {
    const extra = extras[index] ?? {};
    const isClosing = step.kind === "finished" || step.kind === "discarded";
    return {
      key: `${step.kind}-${index}`,
      time: discardByLabel(step.at, now, timeZone),
      label: step.kind === "pumped" && type === "formula" ? "Prepared" : SHORT_LABEL[step.kind],
      place: PLACE[step.kind] ?? null,
      deadline: isClosing ? null : `${step.kind === "moved_freezer" ? "Best by" : "Discard by"} ${discardByLabel(step.discardBy, now, timeZone)}`,
      isCurrent: index === steps.length - 1,
      isEdited: (extra.editedFrom?.length ?? 0) > 0,
      editedFrom: extra.editedFrom?.[0] ?? null,
      fromFeed: Boolean(extra.fromFeed),
      by: extra.by ?? null,
    };
  });
}

/** Whether the History section starts open: when there is more than the creation step. */
export const isTimelineOpenByDefault = (stepCount: number): boolean => stepCount >= 2;

/** The question asked before Undo last step. */
export const undoQuestion = (type: MilkType, lastKind: MilkEventKind): string =>
  `Undo "${(lastKind === "pumped" && type === "formula" ? "Prepared" : stepText(type, lastKind)).replace(/, room temp$/, "")}"?`;
