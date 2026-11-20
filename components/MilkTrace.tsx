"use client";
import { useMemo, useState, type ReactNode } from "react";
import Sheet from "./Sheet";
import MilkHistory from "./MilkHistory";
import MilkUndoButton from "./MilkUndoButton";
import InlineDelete from "./InlineDelete";
import MilkNoticeBox from "./MilkNoticeBox";
import { milkNotice } from "@/lib/milk-notices";
import { DELETE_MILK_QUESTION, DELETE_NOTE_QUESTION } from "@/lib/delete-flow";
import { deleteQuickLog } from "@/app/(app)/actions";
import { useNow } from "./useNow";
import { describeMilk, type MilkType } from "@/lib/milk";
import { cacheColumns, deriveBatch, isTerminalStatus, milkStatusLabel } from "@/lib/milk-lifecycle";
import { feedStepKeys, liveEvents, type TraceEvent } from "@/lib/milk-rows";

/**
 * The whole milk row as a 44px-high button that opens the Milk trace: every step of the batch, read-only,
 * with the same History list as Milk watch. The only change allowed from here is "Undo last step" (which reopens a
 * closed batch), exactly as on the Milk watch card.
 */
export default function MilkTrace({ id, type, events, timeZone, utcOffset, ariaLabel, className, children }: {
  id: string; type: MilkType; events: TraceEvent[]; timeZone: string; utcOffset: string; ariaLabel: string; className?: string; children: ReactNode;
}) {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setIsOpen(true)} aria-haspopup="dialog" aria-label={ariaLabel} className={`min-h-11 text-left ${className ?? ""}`}>
        {children}
      </button>
      {isOpen && <TraceSheet id={id} type={type} events={events} timeZone={timeZone} utcOffset={utcOffset} onClose={() => setIsOpen(false)} />}
    </>
  );
}

function TraceSheet({ id, type, events, timeZone, utcOffset, onClose }: {
  id: string; type: MilkType; events: TraceEvent[]; timeZone: string; utcOffset: string; onClose: () => void;
}) {
  const now = useNow();
  const batch = useMemo(() => {
    try { return deriveBatch(type, liveEvents(events), utcOffset); } catch { return null; }
  }, [type, events, utcOffset]);
  const columns = batch ? cacheColumns(batch) : null;
  const title = columns ? describeMilk({ type, state: columns.state, location: columns.location, thawMethod: columns.thaw_method }) : "Milk";
  const isClosed = batch ? isTerminalStatus(batch.status) : false;
  const notice = batch && now !== null ? milkNotice({ type, batch, now: new Date(now), timeZone }) : null;

  return (
    <Sheet title="Milk trace" onClose={onClose}>
      <p className="flex flex-wrap items-center gap-2 text-sm font-extrabold">
        {title}
        {batch && (
          <span className="rounded-full bg-lav px-2.5 py-0.5 text-xs font-extrabold text-[#5b3fa6]">{milkStatusLabel(batch.status)}</span>
        )}
      </p>
      {notice && <MilkNoticeBox notice={notice} />}
      {!batch && <p className="text-[13px] font-bold text-berry-ink">This milk&apos;s history couldn&apos;t be read.</p>}
      {batch && now !== null && (
        <MilkHistory type={type} steps={batch.steps} feedKeys={feedStepKeys(events)} now={new Date(now)} timeZone={timeZone} />
      )}
      {batch && (
        <p className="text-xs font-semibold text-muted">
          {isClosed ? "This milk is closed, so the trace is read-only." : "Use the Milk watch card to add steps."}
          {batch.steps.length > 1 && (isClosed ? " Undoing the last step reopens it." : "")}
        </p>
      )}
      {batch && batch.steps.length > 1 && <MilkUndoButton id={id} />}
      {/* A refusal (feed notes still use this milk) shows here and deletes nothing. */}
      <InlineDelete busy="delete" action={deleteQuickLog} data={{ id }} onDeleted={onClose}
        question={batch && batch.steps.length > 1 ? DELETE_MILK_QUESTION : DELETE_NOTE_QUESTION} />
    </Sheet>
  );
}
