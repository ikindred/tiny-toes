"use client";
import { useState, type FormEvent, type ReactNode } from "react";
import LogSheet from "./LogSheet";
import InlineDelete from "./InlineDelete";
import { Icon } from "./icons";
import { Field, inputCls } from "./ui";
import { useGuardedAction } from "./pending";
import { DELETE_NOTE_QUESTION } from "@/lib/delete-flow";
import { deleteSleep, updateSleep } from "@/app/(app)/sleepActions";

export interface SleepEditTarget { id: string; startedAtLocal: string; endedAtLocal: string; note: string }

/** The whole sleep row as one button that opens its details: times and note, Save, and Delete behind a confirm step. */
export default function SleepEditTrigger({ target, ariaLabel, className, children }: {
  target: SleepEditTarget; ariaLabel: string; className?: string; children: ReactNode;
}) {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setIsOpen(true)} aria-haspopup="dialog" aria-label={ariaLabel} className={`min-h-11 text-left ${className ?? ""}`}>
        {children}
      </button>
      {isOpen && <SleepSheet target={target} onClose={() => setIsOpen(false)} />}
    </>
  );
}

function SleepSheet({ target, onClose }: { target: SleepEditTarget; onClose: () => void }) {
  const { run, isPending, error } = useGuardedAction("save");
  const [startedAt, setStartedAt] = useState(target.startedAtLocal);
  const [endedAt, setEndedAt] = useState(target.endedAtLocal);
  const [note, setNote] = useState(target.note);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const formData = new FormData();
    formData.set("id", target.id);
    formData.set("started_at", startedAt);
    formData.set("ended_at", endedAt);
    formData.set("note", note);
    if (await run(() => updateSleep(formData))) onClose();
  }

  return (
    <LogSheet title="Edit sleep" icon={<Icon name="moon" size={22} />} onClose={onClose} onSubmit={onSubmit} isSaving={isPending} error={error}
      footerExtra={<InlineDelete busy="delete" action={deleteSleep} data={{ id: target.id }} question={DELETE_NOTE_QUESTION} onDeleted={onClose} />}>
      <Field label="Fell asleep">
        <input type="datetime-local" required value={startedAt} onChange={(e) => setStartedAt(e.target.value)} className={`${inputCls} min-w-0`} />
      </Field>
      <Field label="Woke up (leave empty if still asleep)">
        <input type="datetime-local" value={endedAt} onChange={(e) => setEndedAt(e.target.value)} className={`${inputCls} min-w-0`} />
      </Field>
      <Field label="Note">
        <input value={note} onChange={(e) => setNote(e.target.value)} className={inputCls} placeholder="Slept in the stroller…" />
      </Field>
    </LogSheet>
  );
}
