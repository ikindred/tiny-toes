"use client";
import { useState } from "react";
import ImpactConfirm from "./ImpactConfirm";
import { useGuardedAction } from "./pending";
import { undoMilkEvent } from "@/app/(app)/actions";

/** "Undo last step" as a small text button at the end of the timeline; it asks first, naming the step. On a closed batch it reopens it. */
export default function MilkUndoButton({ id, question }: { id: string; question: string }) {
  const { run, isPending, error } = useGuardedAction("save");
  const [isAsking, setIsAsking] = useState(false);
  async function undo() {
    const formData = new FormData();
    formData.set("id", id);
    if (await run(() => undoMilkEvent(formData))) setIsAsking(false);
  }
  return (
    <div className="space-y-1">
      {isAsking
        ? <ImpactConfirm text={question} isBusy={isPending} onConfirm={() => void undo()} onCancel={() => setIsAsking(false)} />
        : (
          <button type="button" onClick={() => setIsAsking(true)}
            className="inline-flex min-h-11 items-center text-[13px] font-bold text-muted underline">Undo last step</button>
        )}
      {error && <span role="alert" className="block text-xs font-bold text-alert">{error}</span>}
    </div>
  );
}
