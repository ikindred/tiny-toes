"use client";
import { useContext, useEffect, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import Spinner from "./Spinner";
import { btnCls } from "./ui";
import { FormPendingContext, useBeginPending, usePending } from "./pending";

/**
 * Submit button for forms: disabled with a spinner while the form is submitting (GuardedForm or a plain
 * form action) and while any photo upload is running, so Save can't fire before the files exist.
 */
export default function SubmitButton({ children, pendingLabel = "Saving…", className = btnCls }: {
  children: ReactNode; pendingLabel?: string; className?: string;
}) {
  const { pending: isFormStatusPending } = useFormStatus();
  const isGuardedPending = useContext(FormPendingContext);
  const { isUploading } = usePending();
  const begin = useBeginPending();
  const isPending = isFormStatusPending || isGuardedPending;

  // Plain `<form action>` submissions don't go through useGuardedAction, so register them with the overlay here.
  useEffect(() => (isFormStatusPending ? begin() : undefined), [isFormStatusPending, begin]);

  return (
    <button disabled={isPending || isUploading} aria-busy={isPending}
      className={`${className} inline-flex items-center justify-center gap-2 disabled:opacity-60`}>
      {(isPending || isUploading) && <Spinner />}
      {isPending ? pendingLabel : isUploading ? "Uploading…" : children}
    </button>
  );
}
