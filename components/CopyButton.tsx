"use client";
import { useState } from "react";
import { Icon } from "./icons";
import { ghostBtn } from "./ui";

const FEEDBACK_MS = 1500;

/**
 * Copies text to the clipboard and says so: the label becomes "Copied" with a check for 1.5 seconds, announced politely.
 * Both labels sit in the same grid cell, so the button keeps its width and nothing moves. 44px target. `isCompact`
 * shows only the icon on narrow screens (the label comes back from sm up).
 */
export default function CopyButton({ text, label = "Copy", ariaLabel, isCompact = false, className }: {
  text: string; label?: string; ariaLabel?: string; isCompact?: boolean; className?: string;
}) {
  const [isCopied, setIsCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setIsCopied(true);
      setTimeout(() => setIsCopied(false), FEEDBACK_MS);
    } catch {
      setIsCopied(false);
    }
  }
  return (
    <>
      <button type="button" onClick={() => void copy()} aria-label={ariaLabel ?? label}
        className={`${ghostBtn} flex-none gap-2 px-3 ${isCompact ? "min-w-11 justify-center sm:px-3" : ""} ${className ?? ""}`}>
        <Icon name={isCopied ? "check" : "clip"} size={16} />
        <span aria-hidden="true" className={`inline-grid ${isCompact ? "hidden sm:inline-grid" : ""}`}>
          <span className={`col-start-1 row-start-1 ${isCopied ? "invisible" : ""}`}>{label}</span>
          <span className={`col-start-1 row-start-1 ${isCopied ? "" : "invisible"}`}>Copied</span>
        </span>
      </button>
      <span role="status" aria-live="polite" className="sr-only">{isCopied ? "Copied" : ""}</span>
    </>
  );
}
