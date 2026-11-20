"use client";
import { useState, type ReactNode } from "react";
import { Icon } from "./icons";
import MilkUndoButton from "./MilkUndoButton";
import { discardByLabel } from "@/lib/milk-time";
import { isTimelineOpenByDefault, timelineItems, undoQuestion, type StepExtra } from "@/lib/milk-actions";
import type { DerivedBatch } from "@/lib/milk-lifecycle";
import type { MilkType } from "@/lib/milk";

/**
 * The batch's history as a vertical timeline: the time on the left, a dot per step on the rail, then the label, the
 * place and a muted "Discard by" line. The current step is highlighted. It starts open when there is more than the
 * creation step. Undo last step sits at the end (it asks first). The same component is in the card and the sheet.
 */
export default function MilkTimeline({ id, type, batch, extras, now, timeZone, renderExtra }: {
  id: string; type: MilkType; batch: DerivedBatch; extras: readonly StepExtra[]; now: Date; timeZone: string;
  /** Extra content on a step (Edit time in the details sheet) */
  renderExtra?: (index: number) => ReactNode;
}) {
  const [openWas, setOpenWas] = useState<string | null>(null);
  const items = timelineItems({ type, steps: batch.steps, extras, now, timeZone });
  const last = batch.steps[batch.steps.length - 1];
  return (
    <details open={isTimelineOpenByDefault(items.length)} className="group rounded-2xl bg-white">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-3 text-sm font-extrabold">
        <Icon name="diary" size={18} />History
        <span className="rounded-full bg-lav px-2 py-0.5 text-xs font-extrabold text-[#5b3fa6]">{items.length}</span>
      </summary>
      <div className="space-y-1 px-3 pb-3">
        <ol className="space-y-3 pt-1">
          {items.map((item, index) => (
            <li key={item.key} aria-current={item.isCurrent ? "step" : undefined} className="flex gap-2.5">
              <span className="w-[4.25rem] flex-none pt-0.5 text-right text-[11px] font-extrabold leading-tight text-muted">{item.time}</span>
              <span className="relative flex flex-none flex-col items-center" aria-hidden="true">
                <span className={`mt-1 size-3 rounded-full border-2 ${item.isCurrent ? "border-berry bg-berry" : "border-edge bg-white"}`} />
                {index < items.length - 1 && <span className="mt-0.5 w-0.5 flex-1 bg-edge" />}
              </span>
              <span className="min-w-0 flex-1 pb-1">
                <span className={`block break-words text-sm ${item.isCurrent ? "font-extrabold text-ink" : "font-bold"}`}>
                  {item.label}
                  {item.place && <span className="font-semibold text-muted"> · {item.place}</span>}
                  {item.fromFeed && <span className="font-semibold text-muted"> (from a feed note)</span>}
                  {item.isEdited && item.editedFrom && (
                    <button type="button" aria-expanded={openWas === item.key} onClick={() => setOpenWas(openWas === item.key ? null : item.key)}
                      className="ml-2 inline-flex min-h-8 items-center rounded-full bg-lav px-2.5 align-middle text-[11px] font-extrabold text-[#5b3fa6]">
                      Edited{openWas === item.key ? `: was ${discardByLabel(new Date(item.editedFrom), now, timeZone)}` : ""}
                    </button>
                  )}
                  {renderExtra?.(index)}
                </span>
                {item.deadline && <span className="block text-xs font-semibold text-muted">{item.deadline}</span>}
                {item.by && <span className="block text-xs font-semibold text-muted">Logged by {item.by}</span>}
              </span>
            </li>
          ))}
        </ol>
        {items.length > 1 && <MilkUndoButton id={id} question={undoQuestion(type, last.kind)} />}
      </div>
    </details>
  );
}
