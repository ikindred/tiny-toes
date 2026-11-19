"use client";
import type { ReactNode } from "react";
import { Thumbs } from "./ui";
import { Icon } from "./icons";
import { useConfirm } from "./ConfirmDialog";
import { useNow } from "./useNow";
import { useGuardedAction } from "./pending";
import { discardByLabel, formatTimeLeft } from "@/lib/milk-time";
import { closeMilkLog } from "@/app/(app)/actions";
import {
  DATE_DISPLAY_THRESHOLD_MS, EXPIRED_MESSAGE, FREEZER_PAST_BEST_MESSAGE, milkStatus,
  type MilkResult, type MilkStatus, type WarningLine,
} from "@/lib/milk";

type CloseReason = "finished" | "discarded";

const STATUS_STYLE: Record<MilkStatus, string> = {
  ok: "bg-mint text-teal",
  soon: "bg-butter text-[#6b4a00]",
  expired: "bg-berry text-white",
};
const PENDING_STYLE = "bg-stone-100 text-muted";
const CLOSE_FAILURE = "Couldn't update this milk note. Please try again.";

const finishedBtn =
  "inline-flex min-h-11 items-center rounded-full bg-teal px-4 text-[13px] font-extrabold text-white shadow-[0_3px_0_#1e5443] active:translate-y-px active:shadow-none disabled:opacity-50";
const discardedBtn =
  "inline-flex min-h-11 items-center rounded-full border-2 border-edge bg-ground px-4 text-[13px] font-bold text-muted hover:bg-white disabled:opacity-50";

async function requestClose(id: string, reason: CloseReason): Promise<MilkResult> {
  const formData = new FormData();
  formData.set("id", id);
  formData.set("reason", reason);
  try {
    return await closeMilkLog(formData);
  } catch {
    return { error: CLOSE_FAILURE };
  }
}

/** One open milk note: live countdown, status text + color, and Finished / Discarded actions. */
export default function MilkWatchItem({
  id, discardBy, discardLabel, useByLabel, timeZone, isFrozen, warnings, summary, clockText, note, photoUrls, editSheet,
}: {
  id: string; discardBy: string; discardLabel: string; useByLabel: string; timeZone: string; isFrozen: boolean; warnings: WarningLine[];
  summary: string; clockText: string; note: string | null; photoUrls: string[]; editSheet: ReactNode;
}) {
  const now = useNow();
  const ask = useConfirm();
  const { run, isPending: isBusy, error } = useGuardedAction();

  const view = now === null ? null : milkStatus(new Date(discardBy), now);
  const style = view ? STATUS_STYLE[view.status] : PENDING_STYLE;
  const isDateShown = view !== null && view.remainingMs > DATE_DISPLAY_THRESHOLD_MS;
  const statusText = !view ? "Checking…"
    : view.status === "expired" ? (isFrozen ? FREEZER_PAST_BEST_MESSAGE : "Expired · Discard now")
    : isDateShown ? `OK · Use by ${useByLabel}`
    : view.status === "soon" ? `Use soon · ${formatTimeLeft(view.remainingMs)}`
    : `OK · ${formatTimeLeft(view.remainingMs)}`;

  async function close(reason: CloseReason) {
    await run(() => requestClose(id, reason));
  }

  function onDiscarded() {
    // Read at click time, not render. Expired milk needs no second thought.
    if (Date.now() >= new Date(discardBy).getTime()) { void close("discarded"); return; }
    void ask({
      title: "Discard this milk now?",
      message: "It hasn't expired yet. It will leave Milk watch and be marked as discarded.",
      confirmLabel: "Discard", tone: "default",
      run: async () => {
        const result = await requestClose(id, "discarded");
        if ("error" in result) throw new Error(result.error);
      },
    });
  }

  return (
    <div className="space-y-2 rounded-[20px] bg-[#fff9f5] p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm font-extrabold">{summary}</p>
          <p className="text-[13px] font-semibold text-muted">{clockText}</p>
        </div>
        <span className={`rounded-full px-3 py-1.5 text-xs font-extrabold ${style}`}>{statusText}</span>
      </div>
      {!isDateShown && <p className="text-sm font-bold">{isFrozen ? "Use by" : "Discard by"} {isFrozen || now === null ? discardLabel : discardByLabel(new Date(discardBy), new Date(now), timeZone)}</p>}
      {view?.status === "expired" && !isFrozen && (
        <p className="flex gap-2 text-[13px] font-extrabold text-berry-ink">
          <Icon name="alert" size={18} className="flex-none" />{EXPIRED_MESSAGE}
        </p>
      )}
      {warnings.map((w) => (
        <p key={w.id} className={`flex gap-2 text-[13px] font-bold leading-relaxed ${w.severity === "firm" ? "text-berry-ink" : "text-[#6b4a00]"}`}>
          <Icon name={w.severity === "firm" ? "alert" : "info"} size={16} className="mt-0.5 flex-none" />{w.message}
        </p>
      ))}
      {note && <p className="break-words text-[13px] font-semibold text-muted">{note}</p>}
      <Thumbs urls={photoUrls} />
      {error && <p role="alert" className="text-xs font-bold text-alert">{error}</p>}
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => void close("finished")} disabled={isBusy} className={finishedBtn}>Finished</button>
        <button type="button" onClick={onDiscarded} disabled={isBusy} className={discardedBtn}>Discarded</button>
        {editSheet}
      </div>
    </div>
  );
}
