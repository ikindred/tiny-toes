"use client";
import { acceptInvite } from "./actions";
import type { ActionResult } from "@/lib/action-result";
import { Field, inputCls } from "@/components/ui";
import GuardedForm from "@/components/GuardedForm";
import SubmitButton from "@/components/SubmitButton";
import RelationshipPicker from "@/components/RelationshipPicker";
import { useState } from "react";
import { DEFAULT_RELATIONSHIP, isRelationship, type Relationship } from "@/lib/relationship";

async function accept(formData: FormData): Promise<ActionResult> {
  const result = await acceptInvite({}, formData);
  return result.error ? { error: result.error } : { ok: true };
}

export default function AcceptForm({ token, babyName, defaultName, invitedRelationship, invitedLabel }: {
  token: string; babyName: string; defaultName: string; invitedRelationship?: string; invitedLabel?: string;
}) {
  // The invitee confirms their own relationship; it starts as the one they were invited as (Parent if none).
  const [relationship, setRelationship] = useState<Relationship>(isRelationship(invitedRelationship) ? invitedRelationship : DEFAULT_RELATIONSHIP);
  const [label, setLabel] = useState(invitedLabel ?? "");
  return (
    <GuardedForm action={accept} busy="joinWithCode" resetOnSuccess={false} className="space-y-3">
      <input type="hidden" name="token" value={token} />
      <RelationshipPicker legend={`What's your relation to ${babyName}?`} value={relationship} label={label}
        onChange={(next) => { setRelationship(next.relationship); setLabel(next.label); }} />
      <Field label="Your name (shown on entries)">
        <input name="display_name" defaultValue={defaultName} className={inputCls} placeholder="Mama / Papa" maxLength={60} />
      </Field>
      <SubmitButton busy="joinWithCode" className="min-h-11 w-full rounded-full bg-berry px-5 text-sm font-extrabold text-white shadow-[0_3px_0_#8f1f4c] active:translate-y-px active:shadow-none">
        Accept and join {babyName}&apos;s diary
      </SubmitButton>
    </GuardedForm>
  );
}
