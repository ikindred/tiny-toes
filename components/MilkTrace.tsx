"use client";
import { useMemo, useState, type ReactNode } from "react";
import Sheet from "./Sheet";
import MilkActions from "./MilkActions";
import MilkTimeline from "./MilkTimeline";
import InlineDelete from "./InlineDelete";
import MilkNoticeBox from "./MilkNoticeBox";
import MilkEditDialog, { type MilkDetails } from "./MilkEditDialog";
import MilkStepEdit from "./MilkStepEdit";
import { Icon } from "./icons";
import { ghostBtn } from "./ui";
import { DELETE_MILK_QUESTION, DELETE_NOTE_QUESTION } from "@/lib/delete-flow";
import { deleteQuickLog } from "@/app/(app)/actions";
import { milkNotice } from "@/lib/milk-notices";
import { useNow } from "./useNow";
import { describeMilk, type MilkType } from "@/lib/milk";
import { allowedNext, cacheColumns, deriveBatch, isMilkEventKind, isTerminalStatus, milkStatusLabel } from "@/lib/milk-lifecycle";
import { liveEvents, type TraceEvent } from "@/lib/milk-rows";
import { canEditMilk, describeCorrection, type Correction, type EffectiveEvent } from "@/lib/milk-edit";
import { FEED_STEP_MESSAGE } from "@/lib/milk-edit";

/**
 * The whole milk row as a 44px-high button that opens the Milk trace: every step of the batch with the same History list
 * as Milk watch, Undo last step, and Edit (batch details and the time of a step). Edits are added to the history as
 * corrections, marked "Edited" with the old time on tap. Delete sits at the bottom behind its confirm step.
 */
export default function MilkTrace({ id, type, events, details, corrections, memberNames, timeZone, utcOffset, ariaLabel, className, children }: {
  id: string; type: MilkType; events: TraceEvent[]; details: MilkDetails; corrections: Correction[];
  /** user id to name; set only when the family has more than one member */
  memberNames?: Record<string, string> | null; timeZone: string; utcOffset: string; ariaLabel: string; className?: string; children: ReactNode;
}) {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setIsOpen(true)} aria-haspopup="dialog" aria-label={ariaLabel} className={`min-h-11 text-left ${className ?? ""}`}>
        {children}
      </button>
      {isOpen && (
        <TraceSheet id={id} type={type} events={events} details={details} corrections={corrections} memberNames={memberNames} timeZone={timeZone} utcOffset={utcOffset} onClose={() => setIsOpen(false)} />
      )}
    </>
  );
}

function TraceSheet({ id, type, events, details, corrections, memberNames, timeZone, utcOffset, onClose }: {
  id: string; type: MilkType; events: TraceEvent[]; details: MilkDetails; corrections: Correction[]; memberNames?: Record<string, string> | null; timeZone: string; utcOffset: string; onClose: () => void;
}) {
  const now = useNow();
  const [editing, setEditing] = useState<"batch" | { stepId: string } | null>(null);
  const batch = useMemo(() => {
    try { return deriveBatch(type, liveEvents(events), utcOffset); } catch { return null; }
  }, [type, events, utcOffset]);
  const columns = batch ? cacheColumns(batch) : null;
  const title = columns ? describeMilk({ type, state: columns.state, location: columns.location, thawMethod: columns.thaw_method }) : "Milk";
  const isClosed = batch ? isTerminalStatus(batch.status) : false;
  const notice = batch && now !== null ? milkNotice({ type, batch, now: new Date(now), timeZone }) : null;
  const effective = events.filter((e): e is TraceEvent & { id: string } => Boolean(e.id)).map((e): EffectiveEvent => ({
    id: e.id, kind: e.kind, at: e.at, note: e.note ?? null, voided_at: null, editedFrom: e.editedFrom ?? [], recorded_by: e.recorded_by ?? null,
  }));
  const batchEdits = corrections.filter((c) => c.target_event_id === null);
  const timeText = (iso: string) => new Intl.DateTimeFormat("en-US", { timeZone, hour: "numeric", minute: "2-digit", month: "short", day: "numeric" }).format(new Date(iso));

  // The batch's steps are the live events in order, so these line up with the timeline's items.
  const live = events.filter((e) => !e.voided_at && isMilkEventKind(e.kind));
  const extras = live.map((e) => ({
    editedFrom: e.editedFrom, fromFeed: e.note === "feed", by: e.recorded_by && memberNames ? memberNames[e.recorded_by] ?? null : null,
  }));
  const stepExtra = (index: number): ReactNode => {
    const event = live[index];
    const eventId = event?.id;
    if (!event || !eventId) return null;
    const isFromFeed = event.note === "feed";
    return (
      <span className="ml-2 inline-flex flex-wrap items-center gap-1 align-middle">
        {event.kind !== "pumped" && !isFromFeed && (
          <button type="button" onClick={() => setEditing({ stepId: eventId })} className="inline-flex min-h-8 items-center rounded-full border border-edge px-2.5 text-[11px] font-bold text-muted">
            Edit time
          </button>
        )}
        {isFromFeed && <span className="sr-only">{FEED_STEP_MESSAGE}</span>}
      </span>
    );
  };

  return (
    <Sheet title="Milk trace" onClose={onClose}>
      <p className="flex flex-wrap items-center gap-2 text-sm font-extrabold">
        {title}
        {batch && <span className="rounded-full bg-lav px-2.5 py-0.5 text-xs font-extrabold text-[#5b3fa6]">{milkStatusLabel(batch.status)}</span>}
        {details.amount !== null && <span className="text-[13px] font-semibold text-muted">{details.amount} {details.unit}</span>}
      </p>
      {details.note && <p className="break-words text-[13px] font-semibold text-muted">{details.note}</p>}
      {notice && <MilkNoticeBox notice={notice} />}
      {!batch && <p className="text-[13px] font-bold text-berry-ink">This milk&apos;s history couldn&apos;t be read.</p>}
      {batch && !isClosed && now !== null && (
        <MilkActions id={id} type={type} batch={batch} allowed={allowedNext(type, batch, new Date(now))} timeZone={timeZone} />
      )}
      {batch && now !== null && (
        <MilkTimeline id={id} type={type} batch={batch} extras={extras} now={new Date(now)} timeZone={timeZone} renderExtra={stepExtra} />
      )}
      {batch && isClosed && (
        <p className="text-xs font-semibold text-muted">This milk is closed. You can still edit its details and times; only Undo reopens it.</p>
      )}
      {canEditMilk({ isMember: true }) && batch && (
        <button type="button" onClick={() => setEditing("batch")} className={`${ghostBtn} gap-1.5`}><Icon name="edit" size={16} />Edit batch</button>
      )}
      {batchEdits.length > 0 && (
        <details className="text-[13px] font-semibold">
          <summary className="inline-flex min-h-11 cursor-pointer list-none items-center text-[13px] font-bold text-muted underline">Edits ({batchEdits.length})</summary>
          <ul className="space-y-1 pb-1">
            {batchEdits.map((c, i) => (
              <li key={c.seq ?? i}>{describeCorrection(c).join(" · ")}{c.created_at ? <span className="text-muted"> · {timeText(c.created_at)}</span> : null}</li>
            ))}
          </ul>
        </details>
      )}
      {/* A refusal (feed notes still use this milk) shows here and deletes nothing. */}
      <InlineDelete busy="delete" action={deleteQuickLog} data={{ id }} onDeleted={onClose}
        question={batch && batch.steps.length > 1 ? DELETE_MILK_QUESTION : DELETE_NOTE_QUESTION} />

      {editing === "batch" && (
        <MilkEditDialog milkId={id} type={type} details={details} events={effective} timeZone={timeZone} utcOffset={utcOffset} onClose={() => setEditing(null)} />
      )}
      {editing && editing !== "batch" && (
        <MilkStepEdit milkId={id} type={type} events={effective} eventId={editing.stepId} timeZone={timeZone} utcOffset={utcOffset} onClose={() => setEditing(null)} />
      )}
    </Sheet>
  );
}
