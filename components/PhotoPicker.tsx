"use client";
import { useState } from "react";
import imageCompression from "browser-image-compression";
import { createClient } from "@/lib/supabase/client";
import { Icon } from "./icons";
import { useBeginPending, useUploadTracker } from "./pending";

/** Uploads straight to Supabase Storage (compressed) and exposes paths via a hidden input. */
export default function PhotoPicker({ babyId, name, label = "Add photos", accept = "image/*" }: {
  babyId: string; name: string; label?: string; accept?: string;
}) {
  const [paths, setPaths] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const begin = useBeginPending();
  const beginUpload = useUploadTracker();

  async function onFiles(files: FileList | null) {
    if (!files?.length) return;
    const list = Array.from(files);
    const tracker = beginUpload(list.length);
    setBusy(true); setErr("");
    const supabase = createClient();
    const added: string[] = [];
    try {
      for (const f of list) {
        try {
          const isImg = f.type.startsWith("image/");
          const body = isImg
            ? await imageCompression(f, { maxSizeMB: 0.5, maxWidthOrHeight: 1920, useWebWorker: true })
            : f;
          const ext = (f.name.split(".").pop() || "bin").toLowerCase().replace(/[^a-z0-9]/g, "");
          const path = `${babyId}/${crypto.randomUUID()}.${ext}`;
          const { error } = await supabase.storage.from("baby-media").upload(path, body, { contentType: f.type });
          if (error) throw error;
          added.push(path);
        } catch (e) {
          setErr((e as Error).message || "Upload failed");
        } finally {
          tracker.step();
        }
      }
      setPaths((p) => [...p, ...added]);
    } finally {
      tracker.end();
      setBusy(false);
    }
  }

  /** Drops a just-uploaded file; it isn't referenced by any row yet, so deleting it from Storage is safe. */
  async function removePath(path: string) {
    setErr("");
    setPaths((p) => p.filter((x) => x !== path));
    if (!path.startsWith(`${babyId}/`)) return;
    const release = begin();
    try {
      const { error } = await createClient().storage.from("baby-media").remove([path]);
      if (error) setErr(error.message || "Couldn't delete the file");
    } finally {
      release();
    }
  }

  return (
    <div className="space-y-2">
      <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full border-2 border-dashed border-[#f0a6ba] bg-blush px-4 text-sm font-bold text-berry-ink">
        <Icon name="photo" size={20} />
        {busy ? "Uploading…" : label}
        <input type="file" multiple accept={accept} className="hidden" onChange={(e) => onFiles(e.target.files)} />
      </label>
      {paths.length > 0 && (
        <ul className="space-y-1.5">
          {paths.map((p, i) => (
            <li key={p} className="flex items-center justify-between gap-2 rounded-2xl border-2 border-edge bg-white py-1 pl-3 pr-1 text-xs font-semibold text-muted">
              <span className="truncate">New file {i + 1}</span>
              <button type="button" onClick={() => removePath(p)} aria-label={`Remove new file ${i + 1}`}
                className="inline-flex size-11 flex-none items-center justify-center rounded-full text-muted hover:bg-ground">
                <Icon name="x" size={18} />
              </button>
            </li>
          ))}
        </ul>
      )}
      {err && <p className="text-xs font-semibold text-alert">{err}</p>}
      <input type="hidden" name={name} value={JSON.stringify(paths)} />
    </div>
  );
}
