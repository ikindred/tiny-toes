"use client";
import type { ReactNode } from "react";
import { useConfirm, type ConfirmTone } from "./ConfirmDialog";
import type { ActionResult } from "@/lib/action-result";

/** Button that opens the confirmation dialog and, once confirmed, runs a server action with the given fields. */
export default function ConfirmActionButton({
  action, data, title, message, confirmLabel = "Delete", tone = "danger", className, ariaLabel, children,
}: {
  action: (formData: FormData) => Promise<ActionResult | void>;
  data: Record<string, string>;
  title: string;
  message: string;
  confirmLabel?: string;
  tone?: ConfirmTone;
  className?: string;
  ariaLabel?: string;
  children: ReactNode;
}) {
  const ask = useConfirm();

  function onClick() {
    void ask({
      title, message, confirmLabel, tone,
      run: async () => {
        const formData = new FormData();
        Object.entries(data).forEach(([key, value]) => formData.set(key, value));
        const result = await action(formData);
        // The dialog shows a thrown error and stays open, so an { error } result is rethrown here.
        if (result && "error" in result) throw new Error(result.error);
      },
    });
  }

  return (
    <button type="button" className={className} aria-label={ariaLabel} onClick={onClick}>
      {children}
    </button>
  );
}
