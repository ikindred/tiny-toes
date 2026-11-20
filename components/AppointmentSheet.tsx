"use client";
import { useState, type FormEvent, type ReactNode } from "react";
import LogSheet from "./LogSheet";
import InlineDelete from "./InlineDelete";
import { Icon } from "./icons";
import { Field, inputCls } from "./ui";
import { useGuardedAction } from "./pending";
import { addAppointment, deleteRow, updateAppointment } from "@/app/(app)/actions";
import { DELETE_NOTE_QUESTION } from "@/lib/delete-flow";

export interface AppointmentValues { id: string; title: string; date: string; time: string; location: string; notes: string }

const PRIMARY = "inline-flex min-h-11 items-center gap-1.5 rounded-full bg-berry px-4 text-[13px] font-extrabold text-white shadow-[0_3px_0_#8f1f4c] active:translate-y-px active:shadow-none";

/** The compact primary button in the Calendar header; opens the add dialog (a bottom sheet on phones). */
export function AddAppointmentButton({ today }: { today: string }) {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setIsOpen(true)} aria-haspopup="dialog" className={PRIMARY}>
        <Icon name="plus" size={18} />Add<span className="hidden sm:inline">&nbsp;appointment</span>
      </button>
      {isOpen && <AppointmentDialog initial={{ id: "", title: "", date: today, time: "09:00", location: "", notes: "" }} onClose={() => setIsOpen(false)} />}
    </>
  );
}

/** A list row as one button that opens the details sheet: edit the fields, and Delete behind a confirm step. */
export function AppointmentRowButton({ values, ariaLabel, className, children }: {
  values: AppointmentValues; ariaLabel: string; className?: string; children: ReactNode;
}) {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setIsOpen(true)} aria-haspopup="dialog" aria-label={ariaLabel} className={`min-h-11 text-left ${className ?? ""}`}>
        {children}
      </button>
      {isOpen && <AppointmentDialog initial={values} onClose={() => setIsOpen(false)} />}
    </>
  );
}

function AppointmentDialog({ initial, onClose }: { initial: AppointmentValues; onClose: () => void }) {
  const isEdit = initial.id !== "";
  const { run, isPending, error } = useGuardedAction("save");
  const [values, setValues] = useState(initial);
  const set = (patch: Partial<AppointmentValues>) => setValues((v) => ({ ...v, ...patch }));

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const formData = new FormData();
    for (const [key, value] of Object.entries(values)) formData.set(key, value);
    if (await run(() => (isEdit ? updateAppointment(formData) : addAppointment(formData)))) onClose();
  }

  return (
    <LogSheet title={isEdit ? "Edit appointment" : "Add appointment"} icon={<Icon name="cal" size={22} />} onClose={onClose}
      onSubmit={onSubmit} isSaving={isPending} error={error}
      footerExtra={isEdit ? <InlineDelete busy="delete" action={deleteRow} data={{ table: "appointments", id: initial.id }} question={DELETE_NOTE_QUESTION} onDeleted={onClose} /> : undefined}>
      <Field label="What">
        <input value={values.title} onChange={(e) => set({ title: e.target.value })} required className={inputCls} placeholder="Pediatrician check-up, vaccine…" />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Date"><input type="date" required value={values.date} onChange={(e) => set({ date: e.target.value })} className={`${inputCls} min-w-0`} /></Field>
        <Field label="Time"><input type="time" value={values.time} onChange={(e) => set({ time: e.target.value })} className={`${inputCls} min-w-0`} /></Field>
      </div>
      <Field label="Location"><input value={values.location} onChange={(e) => set({ location: e.target.value })} className={inputCls} /></Field>
      <Field label="Notes"><input value={values.notes} onChange={(e) => set({ notes: e.target.value })} className={inputCls} /></Field>
    </LogSheet>
  );
}
