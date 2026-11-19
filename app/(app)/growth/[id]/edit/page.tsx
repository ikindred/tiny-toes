import GuardedForm from "@/components/GuardedForm";
import SubmitButton from "@/components/SubmitButton";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireBaby, signUrls } from "@/lib/baby";
import { Card, Field, ghostBtn, inputCls } from "@/components/ui";
import PhotoPicker from "@/components/PhotoPicker";
import ExistingPhotos from "@/components/ExistingPhotos";
import { updateMeasurement } from "../../../actions";

export default async function EditMeasurement({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, baby } = await requireBaby();
  const { data: m } = await supabase.from("measurements").select("*").eq("id", id).maybeSingle();
  if (!m) notFound();

  const urls = await signUrls(supabase, m.photo_paths);
  const photos = (m.photo_paths as string[]).filter((p) => urls[p]).map((p) => ({ path: p, url: urls[p] }));

  return (
    <div className="md:col-span-2">
      <Card title="Edit measurement" icon="ruler" tone="butter">
        <GuardedForm action={updateMeasurement} className="space-y-3">
          <input type="hidden" name="id" value={m.id} />
          <Field label="Date"><input type="date" name="measured_on" required defaultValue={m.measured_on} className={inputCls} /></Field>
          <div className="grid grid-cols-3 gap-3">
            <Field label="Weight (kg)"><input name="weight_kg" type="number" step="0.01" min="0" defaultValue={m.weight_kg ?? ""} className={inputCls} /></Field>
            <Field label="Height (cm)"><input name="height_cm" type="number" step="0.1" min="0" defaultValue={m.height_cm ?? ""} className={inputCls} /></Field>
            <Field label="Head (cm)"><input name="head_cm" type="number" step="0.1" min="0" defaultValue={m.head_cm ?? ""} className={inputCls} /></Field>
          </div>
          <Field label="Note"><input name="note" defaultValue={m.note ?? ""} className={inputCls} /></Field>
          <ExistingPhotos photos={photos} name="removed" />
          <PhotoPicker babyId={baby.id} name="photos" label="Add a photo" />
          <div className="flex gap-2">
            <SubmitButton>Save changes</SubmitButton>
            <Link href="/growth" className={ghostBtn}>Cancel</Link>
          </div>
        </GuardedForm>
      </Card>
    </div>
  );
}
