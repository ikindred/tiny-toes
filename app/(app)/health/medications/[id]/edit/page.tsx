import GuardedForm from "@/components/GuardedForm";
import SubmitButton from "@/components/SubmitButton";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireBaby, signUrls } from "@/lib/baby";
import { Card, Field, ghostBtn, inputCls } from "@/components/ui";
import PhotoPicker from "@/components/PhotoPicker";
import MedicationScheduleFields from "@/components/MedicationScheduleFields";
import { FREQUENCY_DEFAULTS, needsTime, parseStoredTimes } from "@/lib/med-schedule";
import ExistingPhotos from "@/components/ExistingPhotos";
import { updateMedication } from "../../../../actions";

export default async function EditMedication({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, baby } = await requireBaby();
  const { data: med } = await supabase.from("medications").select("*").eq("id", id).maybeSingle();
  if (!med) notFound();

  const urls = await signUrls(supabase, med.photo_paths);
  const photos = (med.photo_paths as string[]).filter((p) => urls[p]).map((p) => ({ path: p, url: urls[p] }));

  return (
    <div className="md:col-span-2">
      <Card title="Edit medication" icon="pill" tone="mint">
        <GuardedForm action={updateMedication} busy="save" className="space-y-3">
          <input type="hidden" name="id" value={med.id} />
          <div className="grid grid-cols-2 gap-3">
            <Field label="Name"><input name="name" required defaultValue={med.name} className={inputCls} /></Field>
            <Field label="Dose"><input name="dose" defaultValue={med.dose ?? ""} className={inputCls} placeholder="2.5 mL" /></Field>
          </div>
          <Field label="Notes"><input name="notes" defaultValue={med.notes ?? ""} className={inputCls} placeholder="With food, shake well…" /></Field>
          <MedicationScheduleFields
            initialTimes={needsTime(med.times) && parseStoredTimes(med.times).times.length === 0 ? [...FREQUENCY_DEFAULTS.once] : parseStoredTimes(med.times).times}
            initialStart={med.start_date} initialEnd={med.end_date} initialEmail={med.email_reminder !== false} needsTime={needsTime(med.times)} />
          <ExistingPhotos photos={photos} name="removed" />
          <PhotoPicker babyId={baby.id} name="photos" label="Add a photo (bottle, tube…)" />
          <div className="flex gap-2">
            <SubmitButton busy="save">Save changes</SubmitButton>
            <Link href="/health" className={ghostBtn}>Cancel</Link>
          </div>
        </GuardedForm>
      </Card>
    </div>
  );
}
