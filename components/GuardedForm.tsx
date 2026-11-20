"use client";
import { useState, type FormEvent, type ReactNode } from "react";
import type { ActionResult } from "@/lib/action-result";
import { FormPendingContext, useGuardedAction } from "./pending";
import type { BusyKey } from "@/lib/busy-messages";

/**
 * A form for server actions that return { ok } | { error }. It submits through useGuardedAction, so the whole
 * screen locks while it runs, a failure is shown under the fields with every value kept, and a double submit
 * is ignored. On success the form is remounted so fields and photo pickers start fresh.
 */
export default function GuardedForm({ action, busy, children, className, resetOnSuccess = true, onSuccess }: {
  action: (formData: FormData) => Promise<ActionResult | void>;
  /** The message the overlay shows while the action runs (a key, never free text), or null for no overlay (sign in and sign up). */
  busy: BusyKey | null;
  children: ReactNode;
  className?: string;
  resetOnSuccess?: boolean;
  onSuccess?: () => void;
}) {
  const { run, isPending, error } = useGuardedAction(busy);
  const [formKey, setFormKey] = useState(0);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const formData = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter);
    const isOk = await run(() => action(formData));
    if (!isOk) return;
    onSuccess?.();
    if (resetOnSuccess) setFormKey((key) => key + 1);
  }

  return (
    <FormPendingContext.Provider value={isPending}>
      <form key={formKey} onSubmit={onSubmit} aria-busy={isPending} className={className}>
        {children}
        {error && <p role="alert" className="text-sm font-bold text-alert">{error}</p>}
      </form>
    </FormPendingContext.Provider>
  );
}
