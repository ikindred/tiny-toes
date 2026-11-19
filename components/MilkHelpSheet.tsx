"use client";
import { useEffect, useId, useRef, useState } from "react";
import { Icon } from "./icons";
import { btnCls } from "./ui";
import { EXPIRY_TABLE, MILK_GUIDANCE_NOTE, MILK_WARNINGS } from "@/lib/milk";

/** Info button (44px target) that opens the "Milk safety" sheet: the five warnings and the expiry table. */
export default function MilkHelpSheet() {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setIsOpen(true)} aria-label="Milk safety help"
        className="inline-flex size-11 flex-none items-center justify-center rounded-full text-muted hover:bg-ground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-berry">
        <Icon name="info" size={22} />
      </button>
      {isOpen && <HelpDialog onClose={() => setIsOpen(false)} />}
    </>
  );
}

function HelpDialog({ onClose }: { onClose: () => void }) {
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
      <div className="max-h-[92dvh] space-y-4 overflow-y-auto rounded-t-[26px] border-2 border-edge bg-white px-5 pb-6 pt-5 shadow-[0_4px_0_var(--color-lift)] md:rounded-[26px]">
        <h2 id={titleId} className="font-display text-xl font-semibold text-ink">Milk safety</h2>

        <section className="space-y-2">
          <h3 className="text-sm font-extrabold">Warnings</h3>
          <ul className="space-y-2">
            {MILK_WARNINGS.map((w) => (
              <li key={w.id} className={`flex gap-2.5 rounded-2xl px-3.5 py-2.5 text-[13px] font-bold leading-relaxed ${
                w.severity === "firm" ? "border-2 border-berry text-berry-ink" : "bg-butter text-[#6b4a00]"}`}>
                <Icon name={w.severity === "firm" ? "alert" : "info"} size={18} className="mt-0.5 flex-none" />
                <span><span className="font-extrabold">{w.severity === "firm" ? "Important: " : "Not recommended: "}</span>{w.message}</span>
              </li>
            ))}
          </ul>
        </section>

        <section className="space-y-2">
          <h3 className="text-sm font-extrabold">How long milk keeps</h3>
          <table className="w-full text-left text-[12px] font-semibold">
            <caption className="sr-only">Discard windows by milk type and situation</caption>
            <thead className="text-muted">
              <tr><th scope="col" className="py-1 pr-2">Milk</th><th scope="col" className="py-1 pr-2">Use within</th><th scope="col" className="py-1">Counted from</th></tr>
            </thead>
            <tbody className="divide-y divide-edge align-top">
              {EXPIRY_TABLE.map((row) => (
                <tr key={`${row.milk}-${row.situation}`}>
                  <th scope="row" className="py-1.5 pr-2 font-bold"><span className="text-muted">{row.milk}:</span> {row.situation}</th>
                  <td className="py-1.5 pr-2 font-extrabold">{row.window}</td>
                  <td className="py-1.5 text-muted">{row.clock}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <p className="text-xs font-semibold text-muted">{MILK_GUIDANCE_NOTE}</p>
        <button type="button" onClick={onClose} className={btnCls}>Close</button>
      </div>
    </dialog>
  );
}
