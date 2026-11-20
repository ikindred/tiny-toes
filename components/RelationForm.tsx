"use client";
import { useState } from "react";
import GuardedForm from "./GuardedForm";
import SubmitButton from "./SubmitButton";
import RelationshipPicker from "./RelationshipPicker";
import { Field, inputCls } from "./ui";
import { saveMyRelation } from "@/app/onboarding/relation/actions";
import { onboardingDefaults } from "@/lib/relationship";

/** The onboarding step after creating or joining: name and relationship, Parent preselected so it is one tap to continue. */
export default function RelationForm({ babyName, existing }: {
  babyName: string; existing: { display_name: string | null; relationship: string | null; relationship_label: string | null } | null;
}) {
  const defaults = onboardingDefaults(existing);
  // "Parent" is only a placeholder name from the earlier step, so it is not pre-filled as if the person had typed it.
  const [name, setName] = useState(defaults.displayName === "Parent" ? "" : defaults.displayName);
  const [relationship, setRelationship] = useState(defaults.relationship);
  const [label, setLabel] = useState(defaults.label);
  return (
    <GuardedForm action={saveMyRelation} busy="save" resetOnSuccess={false} className="space-y-4">
      <RelationshipPicker legend={`What's your relation to ${babyName}?`} value={relationship} label={label}
        onChange={(next) => { setRelationship(next.relationship); setLabel(next.label); }} />
      <Field label="Your name (shown on entries)">
        <input name="display_name" value={name} onChange={(e) => setName(e.target.value)} required maxLength={60} className={inputCls} placeholder="Mama / Papa" />
      </Field>
      <SubmitButton busy="save">Continue</SubmitButton>
    </GuardedForm>
  );
}
