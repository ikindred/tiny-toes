"use client";
import { useMemo, useState } from "react";
import { Thumbs, ghostBtn, inputCls } from "./ui";
import { Icon } from "./icons";
import { useConfirm } from "./ConfirmDialog";
import { useNow } from "./useNow";
import { useGuardedAction } from "./pending";
import { addMilkEvent } from "@/app/(app)/actions";
import MilkHistory from "./MilkHistory";
import MilkUndoButton from "./MilkUndoButton";
import { confirmStepText, localRangeError, nounFor } from "@/lib/milk-step-time";
import MilkNoticeBox from "./MilkNoticeBox";
import { milkNotice } from "@/lib/milk-notices";
import { feedStepKeys as feedKeysOf } from "@/lib/milk-rows";
import { FUTURE_SKEW_MS, discardByLabel, formatTimeLeft, resolveLoggedAtInput } from "@/lib/milk-time";
import {
  DATE_DISPLAY_THRESHOLD_MS, FREEZER_PAST_BEST_MESSAGE, describeMilk, milkStatus, toLocalInputValue,
  type MilkStatus, type MilkType,
} from "@/lib/milk";
import {
  MILK_ACTION_LABEL, allowedNext, cacheColumns, deriveBatch, isMilkEventKind, isPastBestBy, isTerminalStatus,
  milkStatusLabel, type MilkEventKind,
} from "@/lib/milk-lifecycle";

/** True once the instant has passed, by the clock at the moment of the call (used in click handlers). */
const hasPassed = (iso: string): boolean => Date.now() >= new Date(iso).getTime();

const STATUS_STYLE: Record<MilkStatus, string> = {
  ok: "bg-mint text-teal",
  soon: "bg-butter text-[#6b4a00]",
  expired: "bg-berry text-white",
};
const PENDING_STYLE = "bg-stone-100 text-muted";

const finishedBtn =
  "inline-flex min-h-11 items-center rounded-full bg-teal px-4 text-[13px] font-extrabold text-white shadow-[0_3px_0_#1e5443] active:translate-y-px active:shadow-none disabled:opacity-50";
const discardedBtn =
  "inline-flex min-h-11 items-center rounded-full border-2 border-edge bg-ground px-4 text-[13px] font-bold text-muted hover:bg-white disabled:opacity-50";

/**
 * One open milk batch. Its status and discard-by are derived from its event trace: the buttons are exactly the
 * steps the rules allow right now, a step can take "now" or an earlier time, History lists every step with the
 * resulting discard-by, and Undo last step removes the latest one (never the first pumped step).
 */
export default function MilkWatchItem({
  id, type, events, discardBy, useByLabel, timeZone, utcOffset, clockText, note, photoUrls,
}: {
  id: string; type: MilkType; events: { kind: string; at: string; fromFeed?: boolean }[]; discardBy: string;
  useByLabel: string; timeZone: string; utcOffset: string; clockText: string; note: string | null; photoUrls: string[];
}) {
  const now = useNow();
  const ask = useConfirm();
  const { run, isPending: isBusy, error } = useGuardedAction("save");
  const [isTimeOpen, setIsTimeOpen] = useState(false);
  const [customAt, setCustomAt] = useState<string | null>(null);
  // True once the time was changed; an untouched time means "now" and the chips act immediately.
  const [isTimeEdited, setIsTimeEdited] = useState(false);
  const [pendingKind, setPendingKind] = useState<Exclude<MilkEventKind, "pumped"> | null>(null);
  const [timeProblem, setTimeProblem] = useState("");

  // The same fold the server runs; if a history can't be read, the card falls back to the cached discard-by.
  const batch = useMemo(() => {
    try {
      return deriveBatch(
        type, events.flatMap((e) => (isMilkEventKind(e.kind) ? [{ kind: e.kind, at: new Date(e.at) }] : [])), utcOffset,
      );
    } catch {
      return null;
    }
  }, [type, events, utcOffset]);
  const feedKeys = feedKeysOf(events.filter((e) => e.fromFeed).map((e) => ({ ...e, note: "feed" })));

  const discardByIso = batch ? batch.discardBy.toISOString() : discardBy;
  const columns = batch ? cacheColumns(batch) : null;
  const selection = columns ? { type, state: columns.state, location: columns.location, thawMethod: columns.thaw_method } : null;
  const nowDate = now === null ? null : new Date(now);
  const allowed = batch && nowDate ? allowedNext(type, batch, nowDate) : [];
  // The picker's range: from the previous step (equal is fine) to now.
  const lastStep = batch?.steps[batch.steps.length - 1];
  const minStep = lastStep ? { local: toLocalInputValue(lastStep.at, timeZone), label: nounFor(lastStep.kind, type) } : null;
  const nowLocal = nowDate ? toLocalInputValue(nowDate, timeZone) : "";
  const rangeError = isTimeOpen && isTimeEdited && customAt && nowLocal ? localRangeError(customAt, { min: minStep, maxLocal: nowLocal }) : null;
  const timeError = rangeError ?? (timeProblem || null);
  const notice = batch && nowDate ? milkNotice({ type, batch, now: nowDate, timeZone }) : null;

  const view = now === null ? null : milkStatus(new Date(discardByIso), now);
  const isClosed = batch ? isTerminalStatus(batch.status) : false;
  const isPastBest = batch && nowDate ? isPastBestBy(batch, nowDate) : false;
  // Expired is the HARD deadline: frozen milk past its 6-month best-by is not expired until 12 months.
  const isExpired = !isClosed && (batch && nowDate ? nowDate.getTime() >= batch.hardDeadline.getTime() : view?.status === "expired");
  const isDateShown = view !== null && !isClosed && view.remainingMs > DATE_DISPLAY_THRESHOLD_MS;

  let style = view ? STATUS_STYLE[view.status] : PENDING_STYLE;
  let statusText: string;
  if (!view || !nowDate) statusText = "Checking…";
  else if (isClosed && batch) {
    style = PENDING_STYLE;
    statusText = `${milkStatusLabel(batch.status)} · ${discardByLabel(batch.closedAt ?? nowDate, nowDate, timeZone)}`;
  } else if (isPastBest) {
    style = STATUS_STYLE.expired;
    statusText = FREEZER_PAST_BEST_MESSAGE;
  } else if (isExpired) {
    style = STATUS_STYLE.expired;
    statusText = "Expired";
  } else if (isDateShown) statusText = `OK · Use by ${useByLabel}`;
  else if (view.status === "soon") statusText = `Use soon · ${formatTimeLeft(view.remainingMs)}`;
  else statusText = `OK · ${formatTimeLeft(view.remainingMs)}`;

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
    const nowLocal = toLocalInputValue(new Date(Date.now() + FUTURE_SKEW_MS), timeZone);
    setCustomAt((previous) => resolveLoggedAtInput(previous ?? next, next, nowLocal));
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

  async function step(kind: MilkEventKind) {
    const problem = problemNow();
    if (problem) { setTimeProblem(problem); setPendingKind(null); return; }
    const formData = new FormData();
    formData.set("id", id);
    formData.set("kind", kind);
    if (isTimeEdited && customAt) formData.set("at", customAt);
    const isOk = await run(() => addMilkEvent(formData));
    if (isOk) resetTime();
  }

  /** A chip tap: acts at once for "now", but asks "Freeze at 9:00 PM?" first when a time was picked. */
  function onChip(kind: Exclude<MilkEventKind, "pumped">) {
    if (kind === "discarded") { onDiscarded(); return; }
    if (isTimeEdited) { setPendingKind(kind); return; }
    void step(kind);
  }

  function onDiscarded() {
    // Read at click time, not render. Expired milk needs no second thought.
    if (hasPassed(discardByIso)) { void step("discarded"); return; }
    if (isTimeEdited) { setPendingKind("discarded"); return; }
    void ask({
      title: "Discard this milk now?",
      message: "It hasn't expired yet. It will leave Milk watch and be marked as discarded.",
      confirmLabel: "Discard", tone: "default",
      run: async () => {
        const formData = new FormData();
        formData.set("id", id);
        formData.set("kind", "discarded");
        if (isTimeEdited && customAt) formData.set("at", customAt);
        const result = await addMilkEvent(formData);
        if ("error" in result) throw new Error(result.error);
        resetTime();
      },
    });
  }

  return (
    <div className="space-y-2 rounded-[20px] bg-[#fff9f5] p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm font-extrabold">{selection ? describeMilk(selection) : "Milk"}</p>
          <p className="text-[13px] font-semibold text-muted">{clockText}</p>
        </div>
        <span className={`rounded-full px-3 py-1.5 text-xs font-extrabold ${style}`}>{statusText}</span>
      </div>
      {notice && <MilkNoticeBox notice={notice} />}
      {!batch && <p className="text-[13px] font-bold text-berry-ink">This milk&apos;s history couldn&apos;t be read, so steps are off. You can still delete the entry.</p>}
      {note && <p className="break-words text-[13px] font-semibold text-muted">{note}</p>}
      <Thumbs urls={photoUrls} />
      {error && <p role="alert" className="text-xs font-bold text-alert">{error}</p>}

      {allowed.length > 0 && (
        <div className="space-y-2">
          <button type="button" onClick={toggleTime} aria-expanded={isTimeOpen}
            className="inline-flex min-h-11 items-center gap-1.5 text-[13px] font-bold text-muted underline">
            <Icon name="clock" size={16} />{isTimeOpen ? "Use now" : "Change time"}
          </button>
          {isTimeOpen && (
            <div className="space-y-1">
              <label htmlFor={`${id}-when`} className="text-xs font-bold text-muted">When did this happen?</label>
              <div className="flex items-center gap-2">
                <input id={`${id}-when`} type="datetime-local" value={customAt ?? ""} min={minStep?.local} max={nowLocal || undefined}
                  aria-invalid={timeError !== null} aria-describedby={`${id}-when-help`} onChange={(e) => onTimeChange(e.target.value)}
                  className={`${inputCls} min-w-0 flex-1`} />
                <button type="button" onClick={useCurrentTime} className={`${ghostBtn} flex-none`}>Now</button>
              </div>
              <p id={`${id}-when-help`} className="text-xs font-semibold text-muted">Pick the time first, then tap what happened.</p>
              {timeError && <p role="alert" className="text-xs font-bold text-alert">{timeError}</p>}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            {allowed.map((kind) => {
              if (kind === "pumped") return null;
              const cls = kind === "finished" ? finishedBtn : kind === "discarded" ? discardedBtn : `${ghostBtn} disabled:opacity-50`;
              return <button key={kind} type="button" onClick={() => onChip(kind)} disabled={isBusy || timeError !== null} className={cls}>{MILK_ACTION_LABEL[kind]}</button>;
            })}
          </div>

          {pendingKind && customAt && (
            <div role="group" aria-label="Confirm this step" className="flex flex-wrap items-center gap-2 rounded-2xl border-2 border-edge bg-white px-3 py-2">
              <p className="min-w-0 flex-1 text-sm font-extrabold">{confirmStepText(pendingKind, customAt)}</p>
              <button type="button" disabled={isBusy} onClick={() => void step(pendingKind)} className={finishedBtn}>Confirm</button>
              <button type="button" disabled={isBusy} onClick={() => setPendingKind(null)} className={ghostBtn}>Cancel</button>
            </div>
          )}
        </div>
      )}

      {batch && (
        <div className="flex flex-wrap items-start justify-between gap-2">
          <details className="min-w-0 flex-1">
            <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-1.5 text-[13px] font-bold text-muted underline">
              <Icon name="diary" size={16} />History ({batch.steps.length})
            </summary>
            {nowDate && <MilkHistory type={type} steps={batch.steps} feedKeys={feedKeys} now={nowDate} timeZone={timeZone} />}
          </details>
          {batch.steps.length > 1 && <MilkUndoButton id={id} />}
        </div>
      )}
    </div>
  );
}
