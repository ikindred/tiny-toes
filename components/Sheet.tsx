"use client";
import { useEffect, useId, useRef, type ReactNode } from "react";
import { btnCls } from "./ui";

/** A modal sheet: slides up from the bottom on phones, a centred dialog from md up. Escape and a backdrop tap close it. */
export default function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    dialog.showModal();
    return () => { if (dialog.open) dialog.close(); };
  }, []);

  return (
    <dialog ref={dialogRef} aria-labelledby={titleId}
      onCancel={(e) => { e.preventDefault(); onClose(); }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
      className="fixed inset-x-0 bottom-0 top-auto m-0 w-full max-w-none bg-transparent p-0 backdrop:bg-[rgb(59_47_58/0.45)] md:inset-0 md:m-auto md:h-fit md:max-w-lg">
      <div className="max-h-[92dvh] space-y-3 overflow-y-auto rounded-t-[26px] border-2 border-edge bg-white px-5 pb-6 pt-5 shadow-[0_4px_0_var(--color-lift)] md:rounded-[26px]">
        <h2 id={titleId} className="font-display text-xl font-semibold text-ink">{title}</h2>
        {children}
        <button type="button" onClick={onClose} className={btnCls}>Close</button>
      </div>
    </dialog>
  );
}
