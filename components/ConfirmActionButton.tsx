"use client";
import type { ReactNode } from "react";
import { useConfirm, type ConfirmTone } from "./ConfirmDialog";

/** Button that opens the confirmation dialog and, once confirmed, runs a server action with the given fields. */
export default function ConfirmActionButton({
  action, data, title, message, confirmLabel = "Delete", tone = "danger", className, ariaLabel, children,
}: {
  action: (formData: FormData) => Promise<void>;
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
        await action(formData);
      },
    });
  }

  return (
    <button type="button" className={className} aria-label={ariaLabel} onClick={onClick}>
      {children}
    </button>
  );
}
