import GuardedForm from "@/components/GuardedForm";
import SubmitButton from "@/components/SubmitButton";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireBaby, signUrls } from "@/lib/baby";
import { Card, Field, ghostBtn, inputCls, KINDS, type Kind } from "@/components/ui";
import PhotoPicker from "@/components/PhotoPicker";
import ExistingPhotos from "@/components/ExistingPhotos";
import { updateEntry } from "../../../actions";

export default async function EditEntry({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, baby } = await requireBaby();
  const { data: entry } = await supabase.from("entries").select("*").eq("id", id).maybeSingle();
  if (!entry) notFound();

  const urls = await signUrls(supabase, entry.photo_paths);
  const photos = (entry.photo_paths as string[])
    .filter((path) => urls[path])
    .map((path) => ({ path, url: urls[path] }));

  return (
    <div className="md:col-span-2">
      <Card title="Edit entry" icon="diary">
        <GuardedForm action={updateEntry} className="space-y-3">
          <input type="hidden" name="id" value={entry.id} />
          <div className="grid grid-cols-2 gap-3">
            <Field label="Type">
              <select name="kind" defaultValue={entry.kind} className={inputCls}>
                {(Object.keys(KINDS) as Kind[]).map((k) => <option key={k} value={k}>{KINDS[k].label}</option>)}
              </select>
            </Field>
            <Field label="Date">
              <input type="date" name="entry_date" required defaultValue={entry.entry_date} className={inputCls} />
            </Field>
          </div>
          <Field label="Title"><input name="title" required defaultValue={entry.title} className={inputCls} /></Field>
          <Field label="Description"><textarea name="body" rows={4} defaultValue={entry.body ?? ""} className={inputCls} /></Field>
          <ExistingPhotos photos={photos} name="removed" />
          <PhotoPicker babyId={baby.id} name="photos" />
          <div className="flex gap-2">
            <SubmitButton>Save changes</SubmitButton>
            <Link href="/diary" className={ghostBtn}>Cancel</Link>
          </div>
        </GuardedForm>
      </Card>
    </div>
  );
}
