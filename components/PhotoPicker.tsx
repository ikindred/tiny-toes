"use client";
import { useState } from "react";
import imageCompression from "browser-image-compression";
import { createClient } from "@/lib/supabase/client";
import { Icon } from "./icons";

/** Uploads straight to Supabase Storage (compressed) and exposes paths via a hidden input. */
export default function PhotoPicker({ babyId, name, label = "Add photos", accept = "image/*" }: {
  babyId: string; name: string; label?: string; accept?: string;
}) {
  const [paths, setPaths] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  async function onFiles(files: FileList | null) {
    if (!files?.length) return;
    setBusy(true); setErr("");
    const supabase = createClient();
    const added: string[] = [];
    for (const f of Array.from(files)) {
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
      }
    }
    setPaths((p) => [...p, ...added]);
    setBusy(false);
  }

  return (
    <div className="space-y-2">
      <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full border-2 border-dashed border-[#f0a6ba] bg-blush px-4 text-sm font-bold text-berry-ink">
        <Icon name="photo" size={20} />
        {busy ? "Uploading…" : label}
        <input type="file" multiple accept={accept} className="hidden" onChange={(e) => onFiles(e.target.files)} />
      </label>
      {paths.length > 0 && <p className="text-xs font-semibold text-muted">{paths.length} file(s) attached</p>}
      {err && <p className="text-xs font-semibold text-alert">{err}</p>}
      <input type="hidden" name={name} value={JSON.stringify(paths)} />
    </div>
  );
}
