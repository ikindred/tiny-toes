"use client";
import { useState, type FormEvent } from "react";
import Link from "next/link";
import { Field, ghostBtn, inputCls, KINDS, type Kind } from "./ui";
import { DeferredPhotos } from "./LogFields";
import ExistingPhotos, { type ExistingPhoto } from "./ExistingPhotos";
import Spinner from "./Spinner";
import { useGuardedAction } from "./pending";
import { addEntry, updateEntry } from "@/app/(app)/actions";
import { createUploadSession } from "@/lib/quick-log-form";
import { removePhotos, uploadPhoto } from "@/lib/upload-photo";

export interface EntryValues { id: string; kind: string; entry_date: string; title: string; body: string }

/**
 * Create and edit for a diary entry. Photos are held in memory and uploaded only on Save, so cancelling or leaving the
 * page creates no files. The counter ("3 / 10") includes the photos already on the entry; at 10 Add is disabled.
 */
export default function EntryForm({ babyId, initial, photos = [], cancelHref }: {
  babyId: string; initial: EntryValues; photos?: ExistingPhoto[]; cancelHref?: string;
}) {
  const isEdit = initial.id !== "";
  const { run, isPending, error } = useGuardedAction();
  const [values, setValues] = useState(initial);
  const [files, setFiles] = useState<File[]>([]);
  const [removed, setRemoved] = useState<string[]>([]);
  const [session] = useState(() => createUploadSession((file) => uploadPhoto(babyId, file), removePhotos));
  const set = (patch: Partial<EntryValues>) => setValues((v) => ({ ...v, ...patch }));
  const keptExisting = photos.length - removed.length;

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const isOk = await run(async () => {
      const paths = await session.uploadAll(files);
      const formData = new FormData();
      formData.set("id", values.id);
      formData.set("kind", values.kind);
      formData.set("entry_date", values.entry_date);
      formData.set("title", values.title);
      formData.set("body", values.body);
      formData.set("photos", JSON.stringify(paths));
      formData.set("removed", JSON.stringify(removed));
      return isEdit ? updateEntry(formData) : addEntry(formData);
    });
    if (!isOk) return;
    await session.confirmSaved().catch(() => undefined);
    if (!isEdit) { setValues(initial); setFiles([]); }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-3">
      <div className="grid grid-cols-2 gap-3">
        <Field label="Type">
          <select value={values.kind} onChange={(e) => set({ kind: e.target.value })} className={`${inputCls} min-w-0`}>
            {(Object.keys(KINDS) as Kind[]).map((k) => <option key={k} value={k}>{KINDS[k].label}</option>)}
          </select>
        </Field>
        <Field label="Date"><input type="date" required value={values.entry_date} onChange={(e) => set({ entry_date: e.target.value })} className={`${inputCls} min-w-0`} /></Field>
      </div>
      <Field label="Title"><input required value={values.title} onChange={(e) => set({ title: e.target.value })} className={inputCls} placeholder="First smile, rolled over, fever at night…" /></Field>
      <Field label="Description"><textarea rows={4} value={values.body} onChange={(e) => set({ body: e.target.value })} className={inputCls} /></Field>
      {isEdit && <ExistingPhotos photos={photos} name="removed_unused" onChange={setRemoved} />}
      <DeferredPhotos files={files} onChange={setFiles} limit={{ otherCount: keptExisting }} />
      {error && <p role="alert" className="text-sm font-bold text-alert">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={isPending}
          className="inline-flex min-h-11 items-center gap-2 rounded-full bg-berry px-5 text-sm font-extrabold text-white shadow-[0_3px_0_#8f1f4c] active:translate-y-px active:shadow-none disabled:opacity-60">
          {isPending && <Spinner size={18} />}{isPending ? "Saving…" : isEdit ? "Save changes" : "Save entry"}
        </button>
        {cancelHref && <Link href={cancelHref} className={ghostBtn}>Cancel</Link>}
      </div>
    </form>
  );
}
