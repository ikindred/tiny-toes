"use client";
import { acceptInvite } from "./actions";
import type { ActionResult } from "@/lib/action-result";
import { Field, inputCls } from "@/components/ui";
import GuardedForm from "@/components/GuardedForm";
import SubmitButton from "@/components/SubmitButton";

async function accept(formData: FormData): Promise<ActionResult> {
  const result = await acceptInvite({}, formData);
  return result.error ? { error: result.error } : { ok: true };
}

export default function AcceptForm({ token, babyName, defaultName }: { token: string; babyName: string; defaultName: string }) {
  return (
    <GuardedForm action={accept} resetOnSuccess={false} className="space-y-3">
      <input type="hidden" name="token" value={token} />
      <Field label="Your name (shown on entries)">
        <input name="display_name" defaultValue={defaultName} className={inputCls} placeholder="Mama / Papa" maxLength={60} />
      </Field>
      <SubmitButton pendingLabel="Joining…" className="min-h-11 w-full rounded-full bg-berry px-5 text-sm font-extrabold text-white shadow-[0_3px_0_#8f1f4c] active:translate-y-px active:shadow-none">
        Accept and join {babyName}&apos;s diary
      </SubmitButton>
    </GuardedForm>
  );
}
