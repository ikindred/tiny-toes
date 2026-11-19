"use client";
import { useRef, useState } from "react";
import { ghostBtn, inputCls } from "./ui";

/** Shows a fresh invite link with a Copy button, so it can be sent over Viber/Messenger if email can't be delivered. */
export default function CopyLinkPanel({ url, message, isEmailSent }: { url: string; message: string; isEmailSent: boolean }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [status, setStatus] = useState<"idle" | "copied" | "manual">("idle");

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setStatus("copied");
    } catch {
      // Clipboard blocked: select the text so a manual copy is one gesture away.
      inputRef.current?.select();
      setStatus("manual");
    }
  }

  return (
    <div role="status" className={`space-y-2 rounded-[20px] p-3 ${isEmailSent ? "bg-mint" : "bg-butter"}`}>
      <p className={`text-sm font-bold ${isEmailSent ? "text-teal" : "text-[#6b4a00]"}`}>{message}</p>
      <div className="flex gap-2">
        <input ref={inputRef} readOnly value={url} aria-label="Invitation link" onFocus={(e) => e.currentTarget.select()}
          className={`${inputCls} min-w-0 flex-1 text-xs`} />
        <button type="button" onClick={copy} className={`${ghostBtn} flex-none justify-center`}>
          {status === "copied" ? "Copied" : "Copy link"}
        </button>
      </div>
      {status === "manual" && <p className="text-xs font-semibold text-muted">Copy blocked by your browser. The link is selected, so press Ctrl/Cmd+C.</p>}
    </div>
  );
}
