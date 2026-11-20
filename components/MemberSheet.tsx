"use client";
import { useState, type FormEvent } from "react";
import LogSheet from "./LogSheet";
import InlineDelete from "./InlineDelete";
import RelationshipPicker from "./RelationshipPicker";
import { Icon } from "./icons";
import { Field, inputCls } from "./ui";
import { useGuardedAction } from "./pending";
import { removeMember, updateMember } from "@/app/(app)/family/actions";
import { REMOVE_WARNING, removeQuestion } from "@/lib/family";
import { DEFAULT_RELATIONSHIP, relationshipText, type Relationship } from "@/lib/relationship";

export interface MemberView {
  userId: string; displayName: string | null; relationship: string | null; relationshipLabel: string | null;
}

/** A family member's row as one button that opens their details: name, relationship, Save, and Remove behind a confirm step. */
export default function MemberRow({ member, isYou, canRemove }: { member: MemberView; isYou: boolean; canRemove: boolean }) {
  const [isOpen, setIsOpen] = useState(false);
  const name = member.displayName || "Parent";
  return (
    <li>
      <button type="button" onClick={() => setIsOpen(true)} aria-haspopup="dialog" aria-label={`Open details for ${name}`}
        className="flex min-h-11 w-full items-center gap-2.5 rounded-[20px] bg-[#fff9f5] p-3 text-left">
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-extrabold">{name}</span>
          <span className="block truncate text-[13px] font-semibold text-muted">{relationshipText(member.relationship, member.relationshipLabel)}</span>
        </span>
        {isYou && <span className="flex-none rounded-full bg-blush px-3 py-1 text-xs font-extrabold text-berry-ink">You</span>}
        <Icon name="chevron" size={20} className="flex-none text-muted" />
      </button>
      {isOpen && <MemberSheet member={member} isYou={isYou} canRemove={canRemove} onClose={() => setIsOpen(false)} />}
    </li>
  );
}

function MemberSheet({ member, isYou, canRemove, onClose }: { member: MemberView; isYou: boolean; canRemove: boolean; onClose: () => void }) {
  const { run, isPending, error } = useGuardedAction("save");
  const [name, setName] = useState(member.displayName ?? "");
  const [relationship, setRelationship] = useState<Relationship>(
    (member.relationship as Relationship | null) ?? DEFAULT_RELATIONSHIP,
  );
  const [label, setLabel] = useState(member.relationshipLabel ?? "");

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const formData = new FormData();
    formData.set("user_id", member.userId);
    formData.set("display_name", name);
    formData.set("relationship", relationship);
    formData.set("relationship_label", label);
    if (await run(() => updateMember(formData))) onClose();
  }

  return (
    <LogSheet title={isYou ? "Your details" : `Edit ${member.displayName || "member"}`} icon={<Icon name="family" size={22} />}
      onClose={onClose} onSubmit={onSubmit} isSaving={isPending} error={error}
      footerExtra={canRemove ? (
        <InlineDelete busy="removeMember" action={removeMember} data={{ user_id: member.userId }} question={removeQuestion(member.displayName || "this person")}
          warning={REMOVE_WARNING} triggerLabel="Remove from family" keepLabel="Keep them" confirmLabel="Yes, remove" onDeleted={onClose} />
      ) : undefined}>
      <Field label={isYou ? "Your name (shown on entries)" : "Name"}>
        <input value={name} onChange={(e) => setName(e.target.value)} required maxLength={60} className={inputCls} placeholder="Mama / Papa" />
      </Field>
      <RelationshipPicker legend="Relationship to the baby" value={relationship} label={label}
        onChange={(next) => { setRelationship(next.relationship); setLabel(next.label); }} />
    </LogSheet>
  );
}
