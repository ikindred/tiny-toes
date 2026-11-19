"use client";
import { useActionState } from "react";
import { acceptInvite } from "./actions";
import { Field, inputCls } from "@/components/ui";
import SubmitButton from "@/components/SubmitButton";

export default function AcceptForm({ token, babyName, defaultName }: { token: string; babyName: string; defaultName: string }) {
  const [state, action] = useActionState(acceptInvite, {});
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="token" value={token} />
      <Field label="Your name (shown on entries)">
        <input name="display_name" defaultValue={defaultName} className={inputCls} placeholder="Mama / Papa" maxLength={60} />
      </Field>
      {state.error && <p role="alert" className="text-sm font-bold text-alert">{state.error}</p>}
      <SubmitButton pendingLabel="Joining…" className="min-h-11 w-full rounded-full bg-berry px-5 text-sm font-extrabold text-white shadow-[0_3px_0_#8f1f4c] active:translate-y-px active:shadow-none">
        Accept and join {babyName}&apos;s diary
      </SubmitButton>
    </form>
  );
}
