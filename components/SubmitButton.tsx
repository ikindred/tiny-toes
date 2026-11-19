"use client";
import type { ReactNode } from "react";
import { useFormStatus } from "react-dom";
import Spinner from "./Spinner";
import { btnCls } from "./ui";

/** Submit button for forms with a function action: locks and shows a spinner while the action runs. */
export default function SubmitButton({ children, pendingLabel, className = btnCls }: {
  children: ReactNode; pendingLabel?: string; className?: string;
}) {
  const { pending } = useFormStatus();
  return (
    <button disabled={pending} className={`${className} inline-flex items-center justify-center gap-2 disabled:opacity-60`}>
      {pending && <Spinner />}
      {pending ? (pendingLabel ?? children) : children}
    </button>
  );
}
