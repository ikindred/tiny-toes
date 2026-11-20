"use client";
import { useMemo, useState } from "react";
import { Thumbs, ghostBtn, inputCls } from "./ui";
import { Icon } from "./icons";
import { useConfirm } from "./ConfirmDialog";
import { useNow } from "./useNow";
import { useGuardedAction } from "./pending";
import { addMilkEvent, undoMilkEvent } from "@/app/(app)/actions";
import { FUTURE_SKEW_MS, discardByLabel, formatTimeLeft, resolveLoggedAtInput } from "@/lib/milk-time";
import {
  DATE_DISPLAY_THRESHOLD_MS, EXPIRED_MESSAGE, FREEZER_PAST_BEST_MESSAGE, describeMilk, milkStatus, toLocalInputValue,
  warningLines, type MilkStatus, type MilkType,
} from "@/lib/milk";
import {
  MILK_ACTION_LABEL, allowedNext, cacheColumns, deriveBatch, describeStepLine, isMilkEventKind, isPastBestBy, isTerminalStatus,
  milkStatusLabel, type MilkEventKind,
} from "@/lib/milk-lifecycle";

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
  id, type, events, discardBy, discardLabel, useByLabel, timeZone, utcOffset, clockText, note, photoUrls,
}: {
  id: string; type: MilkType; events: { kind: string; at: string; fromFeed?: boolean }[]; discardBy: string; discardLabel: string;
  useByLabel: string; timeZone: string; utcOffset: string; clockText: string; note: string | null; photoUrls: string[];
}) {
  const now = useNow();
  const ask = useConfirm();
  const { run, isPending: isBusy, error } = useGuardedAction();
  const [isTimeOpen, setIsTimeOpen] = useState(false);
  const [customAt, setCustomAt] = useState<string | null>(null);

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
  const feedStepKeys = new Set(events.filter((e) => e.fromFeed).map((e) => `${e.kind}|${new Date(e.at).getTime()}`));

  const discardByIso = batch ? batch.discardBy.toISOString() : discardBy;
  const columns = batch ? cacheColumns(batch) : null;
  const selection = columns ? { type, state: columns.state, location: columns.location, thawMethod: columns.thaw_method } : null;
  const isFrozen = batch?.liveStatus === "freezer";
  const nowDate = now === null ? null : new Date(now);
  const allowed = batch && nowDate ? allowedNext(type, batch, nowDate) : [];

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
    statusText = "Expired · Discard now";
  } else if (isDateShown) statusText = `OK · Use by ${useByLabel}`;
  else if (view.status === "soon") statusText = `Use soon · ${formatTimeLeft(view.remainingMs)}`;
  else statusText = `OK · ${formatTimeLeft(view.remainingMs)}`;

  function resetTime() {
    setIsTimeOpen(false);
    setCustomAt(null);
  }

  function toggleTime() {
    if (isTimeOpen) { resetTime(); return; }
    // "Now" is read in the click handler, never during render.
    setCustomAt(toLocalInputValue(new Date(), timeZone));
    setIsTimeOpen(true);
  }

  function onTimeChange(next: string) {
    const nowLocal = toLocalInputValue(new Date(Date.now() + FUTURE_SKEW_MS), timeZone);
    setCustomAt((previous) => resolveLoggedAtInput(previous ?? next, next, nowLocal));
  }

  async function step(kind: MilkEventKind) {
    const formData = new FormData();
    formData.set("id", id);
    formData.set("kind", kind);
    if (customAt) formData.set("at", customAt);
    const isOk = await run(() => addMilkEvent(formData));
    if (isOk) resetTime();
  }

  async function undo() {
    const formData = new FormData();
    formData.set("id", id);
    await run(() => undoMilkEvent(formData));
  }

  function onDiscarded() {
    // Read at click time, not render. Expired milk needs no second thought.
    if (Date.now() >= new Date(discardByIso).getTime()) { void step("discarded"); return; }
    void ask({
      title: "Discard this milk now?",
      message: "It hasn't expired yet. It will leave Milk watch and be marked as discarded.",
      confirmLabel: "Discard", tone: "default",
      run: async () => {
        const formData = new FormData();
        formData.set("id", id);
        formData.set("kind", "discarded");
        if (customAt) formData.set("at", customAt);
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
      {!isDateShown && !isClosed && !isPastBest && (
        <p className="text-sm font-bold">
          {isFrozen ? "Use by" : "Discard by"} {isFrozen || nowDate === null ? discardLabel : discardByLabel(new Date(discardByIso), nowDate, timeZone)}
        </p>
      )}
      {isExpired && (
        <p className="flex gap-2 text-[13px] font-extrabold text-berry-ink">
          <Icon name="alert" size={18} className="flex-none" />{EXPIRED_MESSAGE}
        </p>
      )}
      {selection && !isClosed && warningLines(selection).map((w) => (
        <p key={w.id} className={`flex gap-2 text-[13px] font-bold leading-relaxed ${w.severity === "firm" ? "text-berry-ink" : "text-[#6b4a00]"}`}>
          <Icon name={w.severity === "firm" ? "alert" : "info"} size={16} className="mt-0.5 flex-none" />{w.message}
        </p>
      ))}
      {!batch && <p className="text-[13px] font-bold text-berry-ink">This milk&apos;s history couldn&apos;t be read, so steps are off. You can still delete the entry.</p>}
      {note && <p className="break-words text-[13px] font-semibold text-muted">{note}</p>}
      <Thumbs urls={photoUrls} />
      {error && <p role="alert" className="text-xs font-bold text-alert">{error}</p>}

      {allowed.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          {allowed.map((kind) => {
            if (kind === "pumped") return null;
            const onClick = kind === "discarded" ? onDiscarded : () => void step(kind);
            const cls = kind === "finished" ? finishedBtn : kind === "discarded" ? discardedBtn : `${ghostBtn} disabled:opacity-50`;
            return <button key={kind} type="button" onClick={onClick} disabled={isBusy} className={cls}>{MILK_ACTION_LABEL[kind]}</button>;
          })}
        </div>
      )}

      {allowed.length > 0 && (
        <div className="space-y-2">
          <button type="button" onClick={toggleTime} aria-expanded={isTimeOpen}
            className="inline-flex min-h-11 items-center gap-1.5 text-[13px] font-bold text-muted underline">
            <Icon name="clock" size={16} />{isTimeOpen ? "Use now" : "Change time"}
          </button>
          {isTimeOpen && (
            <label className="block space-y-1">
              <span className="text-xs font-bold text-muted">The next step happened at</span>
              <input type="datetime-local" value={customAt ?? ""} onChange={(e) => onTimeChange(e.target.value)} className={inputCls} />
            </label>
          )}
        </div>
      )}

      {batch && (
        <div className="flex flex-wrap items-start justify-between gap-2">
          <details className="min-w-0 flex-1">
            <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-1.5 text-[13px] font-bold text-muted underline">
              <Icon name="diary" size={16} />History ({batch.steps.length})
            </summary>
            {nowDate && (
              <ol className="space-y-1.5 pb-1 pt-1 text-[13px] font-semibold">
                {batch.steps.map((s, i) => (
                  <li key={`${s.kind}-${i}`}>
                    {describeStepLine(type, s, nowDate, timeZone)}
                    {feedStepKeys.has(`${s.kind}|${s.at.getTime()}`) && <span className="text-muted"> (from a feed note)</span>}
                  </li>
                ))}
              </ol>
            )}
          </details>
          {batch.steps.length > 1 && (
            <button type="button" onClick={() => void undo()} disabled={isBusy} className={`${ghostBtn} gap-1.5 disabled:opacity-50`}>
              <Icon name="undo" size={16} />Undo last step
            </button>
          )}
        </div>
      )}
    </div>
  );
}
