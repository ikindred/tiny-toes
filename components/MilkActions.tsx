"use client";
import { useId, useState } from "react";
import { Icon } from "./icons";
import ImpactConfirm from "./ImpactConfirm";
import { ghostBtn, inputCls } from "./ui";
import { useNow } from "./useNow";
import { useGuardedAction } from "./pending";
import { addMilkEvent } from "@/app/(app)/actions";
import { ACTION_ICON, confirmFor, groupActions, whenText, type ActionKind, type MilkAction } from "@/lib/milk-actions";
import { localRangeError, nounFor } from "@/lib/milk-step-time";
import { FUTURE_SKEW_MS, resolveLoggedAtInput } from "@/lib/milk-time";
import { toLocalInputValue, type MilkType } from "@/lib/milk";
import type { DerivedBatch, MilkEventKind } from "@/lib/milk-lifecycle";

// Neutral outline for every action: nothing looks pre-selected. Only the hover/focus tint says what the tap means.
const ACTION_BASE =
  "flex min-h-14 w-full items-center gap-2.5 rounded-2xl border-2 border-edge bg-white px-3 py-2 text-left disabled:opacity-50";
const TINT: Partial<Record<ActionKind, string>> = {
  finished: "hover:border-teal hover:bg-mint focus-visible:bg-mint",
  discarded: "hover:border-berry hover:bg-blush focus-visible:bg-blush",
};
const DEFAULT_TINT = "hover:bg-ground focus-visible:bg-ground";

/** True while the batch can still be used, by the clock at the moment of the call (used in click handlers). */
const isStillUsable = (batch: DerivedBatch): boolean => Date.now() < batch.hardDeadline.getTime();

/**
 * "What happened?" for one open batch: a time row (Now, or the picked time, with Edit), then only the steps the rules
 * allow right now, grouped Store, Feed and Done. Finished and Discarded come last behind a divider. A tap acts at once
 * for "now", and asks first when a time was picked or when the milk still has time left.
 * The same component is used in the Milk watch card and the details sheet.
 */
export default function MilkActions({ id, type, batch, allowed, timeZone }: {
  id: string; type: MilkType; batch: DerivedBatch; allowed: readonly MilkEventKind[]; timeZone: string;
}) {
  const now = useNow();
  const uid = useId();
  const { run, isPending: isBusy, error } = useGuardedAction("save");
  const [isTimeOpen, setIsTimeOpen] = useState(false);
  const [customAt, setCustomAt] = useState<string | null>(null);
  // True once the time was changed; an untouched time means "now" and a tap acts immediately.
  const [isTimeEdited, setIsTimeEdited] = useState(false);
  const [pendingKind, setPendingKind] = useState<ActionKind | null>(null);
  const [timeProblem, setTimeProblem] = useState("");

  const nowDate = now === null ? null : new Date(now);
  const nowLocal = nowDate ? toLocalInputValue(nowDate, timeZone) : "";
  const lastStep = batch.steps[batch.steps.length - 1];
  // The picker's range: from the previous step (equal is fine) to now.
  const minStep = lastStep ? { local: toLocalInputValue(lastStep.at, timeZone), label: nounFor(lastStep.kind, type) } : null;
  const rangeError = isTimeEdited && customAt && nowLocal ? localRangeError(customAt, { min: minStep, maxLocal: nowLocal }) : null;
  const timeError = rangeError ?? (timeProblem || null);
  const hasTimeLeft = nowDate ? nowDate < batch.hardDeadline : true;
  const groups = groupActions(allowed, type);
  if (groups.length === 0) return null;

  const headingId = `${uid}-what`;
  const pending = pendingKind
    ? confirmFor({ kind: pendingKind, isTimeEdited, hasTimeLeft, local: customAt })
    : null;

  function resetTime() {
    setIsTimeOpen(false);
    setCustomAt(null);
    setIsTimeEdited(false);
    setPendingKind(null);
    setTimeProblem("");
  }

  function toggleTime() {
    if (isTimeOpen) { resetTime(); return; }
    // "Now" is read in the click handler, never during render.
    setCustomAt(toLocalInputValue(new Date(), timeZone));
    setIsTimeEdited(false);
    setIsTimeOpen(true);
  }

  function onTimeChange(next: string) {
    const limit = toLocalInputValue(new Date(Date.now() + FUTURE_SKEW_MS), timeZone);
    setCustomAt((previous) => resolveLoggedAtInput(previous ?? next, next, limit));
    setIsTimeEdited(true);
    setPendingKind(null);
    setTimeProblem("");
  }

  /** The "Now" button: back to the current time, so the next tap acts immediately. */
  function useCurrentTime() {
    setCustomAt(toLocalInputValue(new Date(), timeZone));
    setIsTimeEdited(false);
    setPendingKind(null);
    setTimeProblem("");
  }

  /** Checks the picked time against the range again with the clock as it is right now (it may have moved since the render). */
  function problemNow(): string | null {
    if (!isTimeEdited || !customAt) return null;
    return localRangeError(customAt, { min: minStep, maxLocal: toLocalInputValue(new Date(), timeZone) });
  }

  async function step(kind: ActionKind) {
    const problem = problemNow();
    if (problem) { setTimeProblem(problem); setPendingKind(null); return; }
    const formData = new FormData();
    formData.set("id", id);
    formData.set("kind", kind);
    if (isTimeEdited && customAt) formData.set("at", customAt);
    if (await run(() => addMilkEvent(formData))) resetTime();
  }

  function onAction(kind: ActionKind) {
    // The clock is read at click time, not render.
    const { isRequired } = confirmFor({ kind, isTimeEdited, hasTimeLeft: isStillUsable(batch), local: customAt });
    if (isRequired) { setPendingKind(kind); return; }
    void step(kind);
  }

  function renderAction(action: MilkAction) {
    const hintId = `${uid}-${action.kind}-hint`;
    return (
      <button key={action.kind} type="button" aria-describedby={hintId} onClick={() => onAction(action.kind)}
        disabled={isBusy || timeError !== null} className={`${ACTION_BASE} ${TINT[action.kind] ?? DEFAULT_TINT}`}>
        <Icon name={ACTION_ICON[action.kind]} size={22} />
        <span className="min-w-0">
          <span className="block text-sm font-extrabold">{action.label}</span>
          <span id={hintId} className="block text-xs font-semibold leading-snug text-muted">{action.hint}</span>
        </span>
      </button>
    );
  }

  return (
    <div className="space-y-4">
      <div className="space-y-1">
        <div className="flex min-h-11 items-center justify-between gap-2">
          <p className="flex min-w-0 items-center gap-1.5 text-sm font-extrabold">
            <Icon name="clock" size={18} />
            <span className="truncate">When: {whenText(customAt, nowLocal, isTimeEdited)}</span>
          </p>
          <button type="button" onClick={toggleTime} aria-expanded={isTimeOpen} className={`${ghostBtn} flex-none`}>
            {isTimeOpen ? "Use now" : "Edit"}
          </button>
        </div>
        {isTimeOpen && (
          <div className="space-y-1">
            <label htmlFor={`${uid}-when`} className="text-xs font-bold text-muted">When did this happen?</label>
            <div className="flex items-center gap-2">
              <input id={`${uid}-when`} type="datetime-local" value={customAt ?? ""} min={minStep?.local} max={nowLocal || undefined}
                aria-invalid={timeError !== null} aria-describedby={`${uid}-when-help`} onChange={(e) => onTimeChange(e.target.value)}
                className={`${inputCls} min-w-0 flex-1`} />
              <button type="button" onClick={useCurrentTime} className={`${ghostBtn} flex-none`}>Now</button>
            </div>
            <p id={`${uid}-when-help`} className="text-xs font-semibold text-muted">Pick the time first, then tap what happened.</p>
            {timeError && <p role="alert" className="text-xs font-bold text-alert">{timeError}</p>}
          </div>
        )}
      </div>

      <section aria-labelledby={headingId} className="space-y-4">
        <h3 id={headingId} className="text-sm font-extrabold">What happened?</h3>
        {groups.map((group) => {
          const groupId = `${uid}-${group.id}`;
          return (
            <div key={group.id} role="group" aria-labelledby={groupId}
              className={`space-y-2 ${group.id === "done" && groups.length > 1 ? "border-t-2 border-edge pt-4" : ""}`}>
              <p id={groupId} className="text-xs font-extrabold uppercase tracking-wide text-muted">{group.label}</p>
              <div className="grid grid-cols-1 gap-2 min-[400px]:grid-cols-2">{group.actions.map(renderAction)}</div>
            </div>
          );
        })}
      </section>

      {pendingKind && pending?.question && (
        <ImpactConfirm text={pending.question} isBusy={isBusy} onConfirm={() => void step(pendingKind)} onCancel={() => setPendingKind(null)} />
      )}
      {error && <p role="alert" className="text-xs font-bold text-alert">{error}</p>}
    </div>
  );
}
