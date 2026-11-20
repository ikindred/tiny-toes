"use client";
import { useMemo } from "react";
import { Thumbs } from "./ui";
import { useNow } from "./useNow";
import MilkActions from "./MilkActions";
import MilkTimeline from "./MilkTimeline";
import MilkNoticeBox from "./MilkNoticeBox";
import { milkNotice } from "@/lib/milk-notices";
import type { StepExtra } from "@/lib/milk-actions";
import { discardByLabel, formatTimeLeft } from "@/lib/milk-time";
import {
  DATE_DISPLAY_THRESHOLD_MS, FREEZER_PAST_BEST_MESSAGE, describeMilk, milkStatus,
  type MilkStatus, type MilkType,
} from "@/lib/milk";
import {
  allowedNext, cacheColumns, deriveBatch, isMilkEventKind, isPastBestBy, isTerminalStatus, milkStatusLabel,
} from "@/lib/milk-lifecycle";

const STATUS_STYLE: Record<MilkStatus, string> = {
  ok: "bg-mint text-teal",
  soon: "bg-butter text-[#6b4a00]",
  expired: "bg-berry text-white",
};
const PENDING_STYLE = "bg-stone-100 text-muted";

export interface WatchEvent extends StepExtra { kind: string; at: string }

/**
 * One open milk batch. Its status and discard-by are derived from its event trace. Below the header, "What happened?"
 * offers exactly the steps the rules allow right now (see MilkActions), and History is a timeline of every step with
 * Undo last step at its end. The status pill at the top is unchanged.
 */
export default function MilkWatchItem({
  id, type, events, discardBy, useByLabel, timeZone, utcOffset, clockText, note, photoUrls,
}: {
  id: string; type: MilkType; events: WatchEvent[]; discardBy: string;
  useByLabel: string; timeZone: string; utcOffset: string; clockText: string; note: string | null; photoUrls: string[];
}) {
  const now = useNow();

  // Only steps the lifecycle can read, in order, so the timeline items line up with the derived steps.
  const readable = useMemo(() => events.filter((e) => isMilkEventKind(e.kind)), [events]);
  // The same fold the server runs; if a history can't be read, the card falls back to the cached discard-by.
  const batch = useMemo(() => {
    try {
      return deriveBatch(type, readable.flatMap((e) => (isMilkEventKind(e.kind) ? [{ kind: e.kind, at: new Date(e.at) }] : [])), utcOffset);
    } catch {
      return null;
    }
  }, [type, readable, utcOffset]);

  const discardByIso = batch ? batch.discardBy.toISOString() : discardBy;
  const columns = batch ? cacheColumns(batch) : null;
  const selection = columns ? { type, state: columns.state, location: columns.location, thawMethod: columns.thaw_method } : null;
  const nowDate = now === null ? null : new Date(now);
  const allowed = batch && nowDate ? allowedNext(type, batch, nowDate) : [];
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

  return (
    <div className="space-y-4 rounded-[20px] bg-[#fff9f5] p-3">
      <div className="space-y-2">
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
      </div>

      {batch && allowed.length > 0 && <MilkActions id={id} type={type} batch={batch} allowed={allowed} timeZone={timeZone} />}
      {batch && nowDate && (
        <MilkTimeline id={id} type={type} batch={batch} extras={readable} now={nowDate} timeZone={timeZone} />
      )}
    </div>
  );
}
