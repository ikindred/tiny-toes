"use client";
import { useState, type ReactNode } from "react";
import LogDialog, { type EditTarget } from "./LogDialog";

/** The whole row as one 44px-high button that opens the log dialog in edit mode. */
export default function LogEditTrigger({ target, babyId, timeZone, ariaLabel, className, children }: {
  target: EditTarget; babyId: string; timeZone: string; ariaLabel: string; className?: string; children: ReactNode;
}) {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setIsOpen(true)} aria-haspopup="dialog" aria-label={ariaLabel} className={`min-h-11 text-left ${className ?? ""}`}>
        {children}
      </button>
      {isOpen && <LogDialog mode="edit" target={target} babyId={babyId} timeZone={timeZone} onClose={() => setIsOpen(false)} />}
    </>
  );
}
