"use client";
import { useState } from "react";
import { sendInvite, type InviteState } from "@/app/(app)/family/actions";
import type { ActionResult } from "@/lib/action-result";
import { Field, inputCls } from "./ui";
import GuardedForm from "./GuardedForm";
import SubmitButton from "./SubmitButton";
import CopyLinkPanel from "./CopyLinkPanel";
import { DEFAULT_RELATIONSHIP, MAX_RELATIONSHIP_LABEL, RELATIONSHIPS, type Relationship } from "@/lib/relationship";

const IDLE: InviteState = { status: "idle" };
type SentInvite = Extract<InviteState, { status: "sent" }>;

export default function InviteForm() {
  const [sent, setSent] = useState<SentInvite | null>(null);
  const [relationship, setRelationship] = useState<Relationship>(DEFAULT_RELATIONSHIP);

  async function submit(formData: FormData): Promise<ActionResult> {
    const result = await sendInvite(IDLE, formData);
    if (result.status === "error") return { error: result.message };
    if (result.status === "sent") setSent(result);
    return { ok: true };
  }

  return (
    <div className="space-y-3">
      <GuardedForm action={submit} busy="sendInvite" className="space-y-3">
        <Field label="Their email">
          <input name="email" type="email" required autoComplete="off" placeholder="name@example.com" className={inputCls} />
        </Field>
        <Field label="Relationship">
          <select name="relationship" required value={relationship} onChange={(e) => setRelationship(e.target.value as Relationship)} className={inputCls}>
            {RELATIONSHIPS.map((label) => <option key={label} value={label}>{label}</option>)}
          </select>
        </Field>
        {relationship === "Other" && (
          <Field label="Short label (optional)">
            <input name="relationship_label" maxLength={MAX_RELATIONSHIP_LABEL} className={inputCls} placeholder="e.g. Nanny, Aunt" />
          </Field>
        )}
        <SubmitButton busy="sendInvite">Send invite</SubmitButton>
      </GuardedForm>
      {sent && <CopyLinkPanel url={sent.url} message={sent.message} isEmailSent={sent.emailSent} />}
    </div>
  );
}
