"use client";
import { useContext, useEffect, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import Spinner from "./Spinner";
import { btnCls } from "./ui";
import { FormPendingContext, useBeginPending, usePending } from "./pending";
import { busyMessage, type BusyKey } from "@/lib/busy-messages";

/**
 * Submit button for forms: disabled with a spinner while the form is submitting (GuardedForm or a plain
 * form action) and while any photo upload is running, so Save can't fire before the files exist.
 */
export default function SubmitButton({ children, busy, className = btnCls }: {
  children: ReactNode; /** what the button says while pending: a message key */ busy: BusyKey; className?: string;
}) {
  const { pending: isFormStatusPending } = useFormStatus();
  const isGuardedPending = useContext(FormPendingContext);
  const { isUploading } = usePending();
  const begin = useBeginPending();
  const isPending = isFormStatusPending || isGuardedPending;

  // Plain `<form action>` submissions don't go through useGuardedAction, so register them with the overlay here.
  useEffect(() => (isFormStatusPending ? begin(busy) : undefined), [isFormStatusPending, begin, busy]);

  return (
    <button disabled={isPending || isUploading} aria-busy={isPending}
      className={`${className} inline-flex items-center justify-center gap-2 disabled:opacity-60`}>
      {(isPending || isUploading) && <Spinner />}
      {isPending ? busyMessage(busy) : isUploading ? busyMessage("upload") : children}
    </button>
  );
}
