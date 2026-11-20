"use client";
import { Icon } from "./icons";
import { ghostBtn } from "./ui";
import { useGuardedAction } from "./pending";
import { undoMilkEvent } from "@/app/(app)/actions";

/** "Undo last step": removes the batch's latest step (never the first). On a closed batch this reopens it. */
export default function MilkUndoButton({ id }: { id: string }) {
  const { run, isPending, error } = useGuardedAction("save");
  async function undo() {
    const formData = new FormData();
    formData.set("id", id);
    await run(() => undoMilkEvent(formData));
  }
  return (
    <span className="inline-flex flex-col items-start gap-1">
      <button type="button" onClick={() => void undo()} disabled={isPending} className={`${ghostBtn} gap-1.5 disabled:opacity-50`}>
        <Icon name="undo" size={16} />Undo last step
      </button>
      {error && <span role="alert" className="text-xs font-bold text-alert">{error}</span>}
    </span>
  );
}
