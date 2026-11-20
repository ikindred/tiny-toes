"use client";
import { useState, type ReactNode } from "react";
import LogDialog, { type EditTarget } from "./LogDialog";

/** Wraps a row's summary in a 44px-high button that opens the same log dialog, in edit mode. */
export default function LogEditTrigger({ target, babyId, timeZone, className, children }: {
  target: EditTarget; babyId: string; timeZone: string; className?: string; children: ReactNode;
}) {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setIsOpen(true)} aria-haspopup="dialog" className={`min-h-11 text-left ${className ?? ""}`}>
        {children}
        <span className="sr-only">Edit</span>
      </button>
      {isOpen && <LogDialog mode="edit" target={target} babyId={babyId} timeZone={timeZone} onClose={() => setIsOpen(false)} />}
    </>
  );
}
