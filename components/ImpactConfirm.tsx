"use client";
import { ghostBtn } from "./ui";

const confirmBtn = "inline-flex min-h-11 items-center rounded-full bg-berry px-4 text-[13px] font-extrabold text-white shadow-[0_3px_0_#8f1f4c] active:translate-y-px active:shadow-none disabled:opacity-60";

/** "This changes use-by to Tue 5:45 PM and the status to Expired" with Confirm and Cancel, before an edit is saved. */
export default function ImpactConfirm({ text, isBusy, onConfirm, onCancel }: { text: string; isBusy: boolean; onConfirm: () => void; onCancel: () => void }) {
  return (
    <div role="alertdialog" aria-label="Confirm the change" className="space-y-2 rounded-2xl border-2 border-[#e9c77a] bg-butter p-3">
      <p className="text-sm font-extrabold text-[#6b4a00]">{text}</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={onConfirm} disabled={isBusy} className={confirmBtn}>Confirm</button>
        <button type="button" onClick={onCancel} disabled={isBusy} className={ghostBtn}>Cancel</button>
      </div>
    </div>
  );
}
