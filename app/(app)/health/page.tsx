import GuardedForm from "@/components/GuardedForm";
import SubmitButton from "@/components/SubmitButton";
import Link from "next/link";
import { requireBaby, signUrls, todayStr } from "@/lib/baby";
import { Card, Details, Field, Polaroids, ghostBtn, inputCls, fmtDate } from "@/components/ui";
import ConfirmActionButton from "@/components/ConfirmActionButton";
import { Icon } from "@/components/icons";
import PhotoPicker from "@/components/PhotoPicker";
import MedicationScheduleFields from "@/components/MedicationScheduleFields";
import { FREQUENCY_DEFAULTS, needsTime, parseStoredTimes } from "@/lib/med-schedule";
import { formatDoseTime } from "@/lib/notifications/windows";
import { addDoctorNote, addMedication, deleteRow, stopMedication } from "../actions";

const Heading = ({ children }: { children: React.ReactNode }) => (
  <h2 className="px-1.5 pt-1 md:col-span-2 font-display text-xl font-semibold">{children}</h2>
);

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
      <Heading>Medications</Heading>
      <Details summary="Schedule a medication">
        <GuardedForm action={addMedication} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Name"><input name="name" required className={inputCls} /></Field>
            <Field label="Dose"><input name="dose" className={inputCls} placeholder="2.5 mL" /></Field>
          </div>
          <MedicationScheduleFields initialTimes={[...FREQUENCY_DEFAULTS.once]} initialStart={todayStr()} initialEnd={null} initialEmail />
          <Field label="Notes"><input name="notes" className={inputCls} placeholder="With food, shake well…" /></Field>
          <PhotoPicker babyId={baby.id} name="photos" label="Add a photo (bottle, tube…)" />
          <SubmitButton>Save</SubmitButton>
        </GuardedForm>
      </Details>
      {(meds.data ?? []).map((m) => (
        <Card key={m.id} title={m.name} icon="pill" tone={m.active ? "mint" : "lav"}
          right={<span className="text-xs font-bold text-muted">{m.active ? "active" : "stopped"}</span>}>
          <p className="text-sm font-bold">
            {m.dose} · {needsTime(m.times) ? "no time set" : parseStoredTimes(m.times).times.map(formatDoseTime).join(", ")} · from {fmtDate(m.start_date)}{m.end_date && ` to ${fmtDate(m.end_date)}`}
          </p>
          {m.active && needsTime(m.times) && (
            <Link href={`/health/medications/${m.id}/edit`} className="flex min-h-11 items-center gap-2 rounded-2xl bg-butter px-3.5 text-[13px] font-extrabold text-[#6b4a00]">
              <Icon name="info" size={18} className="flex-none" />Set a time. No reminders are sent until you do.
            </Link>
          )}
          <p className="text-xs font-semibold text-muted">{m.email_reminder === false ? "Email reminders off" : "Email reminders on"}</p>
          {m.notes && <p className="text-[13px] font-semibold text-muted">{m.notes}</p>}
          <Polaroids urls={m.photo_paths.map((p: string) => urls[p]).filter(Boolean)} />
          <div className="flex flex-wrap gap-2">
            <Link href={`/health/medications/${m.id}/edit`} className={ghostBtn}>Edit</Link>
            {m.active && <GuardedForm action={stopMedication}><input type="hidden" name="id" value={m.id} /><SubmitButton className={ghostBtn}>Stop</SubmitButton></GuardedForm>}
            <ConfirmActionButton action={deleteRow} data={{ table: "medications", id: m.id }} className={ghostBtn}
              title="Delete this medication?"
              message={`${m.name}, its dose history and its photos will be removed. This can't be undone.`}>Delete</ConfirmActionButton>
          </div>
        </Card>
      ))}

      <Heading>Doctor notes</Heading>
      <Details summary="Add doctor's note">
        <GuardedForm action={addDoctorNote} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Visit date"><input type="date" name="visit_date" defaultValue={todayStr()} className={inputCls} /></Field>
            <Field label="Doctor"><input name="doctor" className={inputCls} /></Field>
          </div>
          <Field label="Clinic / hospital"><input name="clinic" className={inputCls} /></Field>
          <Field label="Summary / diagnosis"><textarea name="summary" required rows={3} className={inputCls} /></Field>
          <Field label="Instructions & follow-up"><textarea name="instructions" rows={3} className={inputCls} /></Field>
          <PhotoPicker babyId={baby.id} name="files" label="Attach prescriptions & results" accept="image/*,application/pdf" />
          <SubmitButton>Save note</SubmitButton>
        </GuardedForm>
      </Details>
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
