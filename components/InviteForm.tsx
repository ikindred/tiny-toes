"use client";
import { useState } from "react";
import { sendInvite, type InviteState } from "@/app/(app)/family/actions";
import type { ActionResult } from "@/lib/action-result";
import { Field, inputCls } from "./ui";
import GuardedForm from "./GuardedForm";
import SubmitButton from "./SubmitButton";
import CopyLinkPanel from "./CopyLinkPanel";
import { RELATIONSHIPS } from "@/lib/invite-shared";

const IDLE: InviteState = { status: "idle" };
type SentInvite = Extract<InviteState, { status: "sent" }>;

export default function InviteForm() {
  const [sent, setSent] = useState<SentInvite | null>(null);

  async function submit(formData: FormData): Promise<ActionResult> {
    const result = await sendInvite(IDLE, formData);
    if (result.status === "error") return { error: result.message };
    if (result.status === "sent") setSent(result);
    return { ok: true };
  }

  return (
    <div className="space-y-3">
      <GuardedForm action={submit} className="space-y-3">
        <Field label="Their email">
          <input name="email" type="email" required autoComplete="off" placeholder="name@example.com" className={inputCls} />
        </Field>
        <Field label="Relationship">
          <select name="relationship" required defaultValue="" className={inputCls}>
            <option value="" disabled>Choose…</option>
            {RELATIONSHIPS.map((label) => <option key={label} value={label}>{label}</option>)}
          </select>
        </Field>
        <SubmitButton pendingLabel="Sending…">Send invite</SubmitButton>
      </GuardedForm>
      {sent && <CopyLinkPanel url={sent.url} message={sent.message} isEmailSent={sent.emailSent} />}
    </div>
  );
}
