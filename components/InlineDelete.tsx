"use client";
import { useState } from "react";
import { Icon } from "./icons";
import { useGuardedAction } from "./pending";
import { DELETE_WARNING, nextDeleteStep, type DeleteStep } from "@/lib/delete-flow";
import type { ActionResult } from "@/lib/action-result";
import type { BusyKey } from "@/lib/busy-messages";
import { busyMessage } from "@/lib/busy-messages";

/**
 * A low-emphasis Delete at the bottom of a details sheet. Tapping it only asks: it swaps in "Delete this note? This
 * can't be undone." with "Keep it" (focused first) and "Yes, delete". Only "Yes, delete" runs the action, and a refusal
 * (milk used by a feed, milk with later steps) shows its message right here and deletes nothing.
 */
export default function InlineDelete({ action, data, question, busy, onDeleted, warning = DELETE_WARNING, triggerLabel = "Delete", keepLabel = "Keep it", confirmLabel = "Yes, delete" }: {
  action: (formData: FormData) => Promise<ActionResult | void>; data: Record<string, string>; question: string; onDeleted: () => void;
  /** The overlay message while the action runs: delete, or removeMember for a family member. */
  busy: BusyKey;
  /** Wording overrides (removing a family member says "Remove", not "Delete"). */
  warning?: string; triggerLabel?: string; keepLabel?: string; confirmLabel?: string;
}) {
  const [step, setStep] = useState<DeleteStep>("idle");
  const { run, isPending, error } = useGuardedAction(busy);

  async function confirm() {
    if (!nextDeleteStep(step, "confirm").shouldRun) return;
    const formData = new FormData();
    Object.entries(data).forEach(([key, value]) => formData.set(key, value));
    if (await run(() => action(formData))) onDeleted();
  }

  return (
    <div className="space-y-2 border-t-2 border-dashed border-edge pt-3">
      {step === "idle" ? (
        <button type="button" onClick={() => setStep(nextDeleteStep(step, "ask").step)}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-full border-2 border-[#f0b8b3] bg-white px-4 text-[13px] font-bold text-alert hover:bg-[#fff5f4]">
          <Icon name="trash" size={16} />{triggerLabel}
        </button>
      ) : (
        <div role="alertdialog" aria-label={`Confirm: ${question}`} className="space-y-2 rounded-2xl border-2 border-[#f0b8b3] bg-[#fff5f4] p-3">
          <p className="text-sm font-extrabold text-alert">{question} <span className="font-semibold text-muted">{warning}</span></p>
          <div className="flex flex-wrap gap-2">
            <button type="button" autoFocus disabled={isPending} onClick={() => setStep(nextDeleteStep(step, "keep").step)}
              className="inline-flex min-h-11 items-center rounded-full border-2 border-edge bg-white px-4 text-[13px] font-extrabold text-ink disabled:opacity-60">
              {keepLabel}
            </button>
            <button type="button" disabled={isPending} onClick={() => void confirm()}
              className="inline-flex min-h-11 items-center rounded-full border-2 border-alert bg-white px-4 text-[13px] font-extrabold text-alert disabled:opacity-60">
              {isPending ? busyMessage(busy) : confirmLabel}
            </button>
          </div>
        </div>
      )}
      {error && <p role="alert" className="text-sm font-bold text-alert">{error}</p>}
    </div>
  );
}
