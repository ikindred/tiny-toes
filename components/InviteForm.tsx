"use client";
import { useActionState } from "react";
import { sendInvite, type InviteState } from "@/app/(app)/family/actions";
import { Field, inputCls } from "./ui";
import SubmitButton from "./SubmitButton";
import CopyLinkPanel from "./CopyLinkPanel";
import { RELATIONSHIPS } from "@/lib/invite-shared";

const IDLE: InviteState = { status: "idle" };

export default function InviteForm() {
  const [state, action] = useActionState(sendInvite, IDLE);
  return (
    <form action={action} className="space-y-3">
      <Field label="Their email">
        <input name="email" type="email" required autoComplete="off" placeholder="name@example.com" className={inputCls} />
      </Field>
      <Field label="Relationship">
        <select name="relationship" required defaultValue="" className={inputCls}>
          <option value="" disabled>Choose…</option>
          {RELATIONSHIPS.map((label) => <option key={label} value={label}>{label}</option>)}
        </select>
      </Field>
      {state.status === "error" && <p role="alert" className="text-sm font-bold text-alert">{state.message}</p>}
      {state.status === "sent" && <CopyLinkPanel url={state.url} message={state.message} isEmailSent={state.emailSent} />}
      <SubmitButton pendingLabel="Sending…">Send invite</SubmitButton>
    </form>
  );
}
