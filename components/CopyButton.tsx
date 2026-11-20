"use client";
import { useState } from "react";
import { Icon } from "./icons";
import { ghostBtn } from "./ui";

/** Copies text to the clipboard and says so ("Copied") for a moment. 44px target. */
export default function CopyButton({ text, label = "Copy", ariaLabel, className }: {
  text: string; label?: string; ariaLabel?: string; className?: string;
}) {
  const [isCopied, setIsCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setIsCopied(true);
      setTimeout(() => setIsCopied(false), 2000);
    } catch {
      setIsCopied(false);
    }
  }
  return (
    <button type="button" onClick={() => void copy()} aria-label={ariaLabel ?? label} className={`${ghostBtn} flex-none gap-1.5 ${className ?? ""}`}>
      <Icon name={isCopied ? "check" : "clip"} size={16} />{isCopied ? "Copied" : label}
    </button>
  );
}
