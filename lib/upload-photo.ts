// Browser-side photo upload and removal (Supabase Storage). Shared by PhotoPicker and the log dialog.
import imageCompression from "browser-image-compression";
import { createClient } from "@/lib/supabase/client";

const BUCKET = "baby-media";
const COMPRESSION = { maxSizeMB: 0.5, maxWidthOrHeight: 1920, useWebWorker: true };

/** Compresses (images) and uploads one file into the baby's folder; returns its storage path. Throws on failure. */
export async function uploadPhoto(babyId: string, file: File): Promise<string> {
  const body = file.type.startsWith("image/") ? await imageCompression(file, COMPRESSION) : file;
  const ext = (file.name.split(".").pop() || "bin").toLowerCase().replace(/[^a-z0-9]/g, "");
  const path = `${babyId}/${crypto.randomUUID()}.${ext}`;
  const { error } = await createClient().storage.from(BUCKET).upload(path, body, { contentType: file.type });
  if (error) throw error;
  return path;
}

/** Deletes files that no row references (just-uploaded, then cancelled). */
export async function removePhotos(paths: string[]): Promise<void> {
  if (!paths.length) return;
  const { error } = await createClient().storage.from(BUCKET).remove(paths);
  if (error) throw error;
}
