import GuardedForm from "@/components/GuardedForm";
import SubmitButton from "@/components/SubmitButton";
import { requireBaby, signUrls, todayStr } from "@/lib/baby";
import { Card, Details, Field, SectionHeading, ghostBtn, inputCls, fmtDate } from "@/components/ui";
import ConfirmActionButton from "@/components/ConfirmActionButton";
import { Icon } from "@/components/icons";
import PhotoPicker from "@/components/PhotoPicker";
import MedicationCard from "./MedicationCard";
import EmptyNote from "@/components/EmptyNote";
import MedicationScheduleFields from "@/components/MedicationScheduleFields";
import { FREQUENCY_DEFAULTS } from "@/lib/med-schedule";
import { addDoctorNote, addMedication, deleteRow } from "../actions";

export default async function Health() {
  const { supabase, baby } = await requireBaby();
  const [notes, meds] = await Promise.all([
    supabase.from("doctor_notes").select("*").eq("baby_id", baby.id).order("visit_date", { ascending: false }),
    supabase.from("medications").select("*").eq("baby_id", baby.id).order("active", { ascending: false }).order("created_at", { ascending: false }),
  ]);
  const urls = await signUrls(supabase, [
    ...(notes.data ?? []).flatMap((n) => n.file_paths),
    ...(meds.data ?? []).flatMap((m) => m.photo_paths),
  ]);

  return (
    <>
      <SectionHeading>Medications</SectionHeading>
      <Details summary="Schedule a medication">
        <GuardedForm action={addMedication} busy="save" className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Name"><input name="name" required className={inputCls} /></Field>
            <Field label="Dose"><input name="dose" className={inputCls} placeholder="2.5 mL" /></Field>
          </div>
          <MedicationScheduleFields initialTimes={[...FREQUENCY_DEFAULTS.once]} initialStart={todayStr()} initialEnd={null} initialEmail />
          <Field label="Notes"><input name="notes" className={inputCls} placeholder="With food, shake well…" /></Field>
          <PhotoPicker babyId={baby.id} name="photos" label="Add a photo (bottle, tube…)" />
          <SubmitButton busy="save">Save</SubmitButton>
        </GuardedForm>
      </Details>
      {(meds.data ?? []).length === 0 && <EmptyNote>No medications yet.</EmptyNote>}
      {(meds.data ?? []).map((m) => <MedicationCard key={m.id} med={m} urls={urls} />)}

      <SectionHeading>Doctor notes</SectionHeading>
      <Details summary="Add doctor's note">
        <GuardedForm action={addDoctorNote} busy="save" className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Visit date"><input type="date" name="visit_date" defaultValue={todayStr()} className={inputCls} /></Field>
            <Field label="Doctor"><input name="doctor" className={inputCls} /></Field>
          </div>
          <Field label="Clinic / hospital"><input name="clinic" className={inputCls} /></Field>
          <Field label="Summary / diagnosis"><textarea name="summary" required rows={3} className={inputCls} /></Field>
          <Field label="Instructions & follow-up"><textarea name="instructions" rows={3} className={inputCls} /></Field>
          <PhotoPicker babyId={baby.id} name="files" label="Attach prescriptions & results" accept="image/*,application/pdf" />
          <SubmitButton busy="save">Save note</SubmitButton>
        </GuardedForm>
      </Details>
      {(notes.data ?? []).length === 0 && <EmptyNote>No doctor notes yet.</EmptyNote>}
      {(notes.data ?? []).map((n) => (
        <Card key={n.id} title={`${fmtDate(n.visit_date)}${n.doctor ? ` · ${n.doctor}` : ""}`} icon="diary" tone="lav"
          right={n.clinic ? <span className="text-xs font-bold text-muted">{n.clinic}</span> : undefined}>
          <p className="whitespace-pre-wrap text-sm font-semibold leading-relaxed">{n.summary}</p>
          {n.instructions && <p className="whitespace-pre-wrap rounded-2xl bg-butter px-3.5 py-2.5 text-sm font-bold leading-relaxed text-[#6b4a00]">{n.instructions}</p>}
          {n.file_paths.length > 0 && (
            <ul className="flex flex-wrap gap-2 text-xs font-bold">
              {n.file_paths.map((p: string, i: number) => urls[p] && (
                <li key={p}><a href={urls[p]} target="_blank" className="inline-flex items-center gap-1.5 rounded-full bg-blush px-3 py-2 text-berry-ink"><Icon name="clip" size={14} />Attachment {i + 1}</a></li>
              ))}
            </ul>
          )}
          <ConfirmActionButton action={deleteRow} data={{ table: "doctor_notes", id: n.id }} className={ghostBtn}
            title="Delete this doctor's note?"
            message="The note and its attachments will be removed. This can't be undone.">Delete</ConfirmActionButton>
        </Card>
      ))}
    </>
  );
}
