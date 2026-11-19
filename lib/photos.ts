import type { createClient } from "@/lib/supabase/server";

type Supabase = Awaited<ReturnType<typeof createClient>>;

const BUCKET = "baby-media";

/** True for a storage path directly inside this baby's folder. */
export const isOwnPath = (babyId: string, path: string): boolean =>
  path.startsWith(`${babyId}/`) && !path.includes("..");

interface PhotoEdit {
  existing: readonly string[];
  removed: readonly string[];
  added: readonly string[];
  babyId: string;
}

/**
 * Pure: the new photo list plus which stored files the edit orphans.
 * Only paths the row already holds can be removed; only this baby's paths can be added.
 */
export function resolvePhotoEdit({ existing, removed, added, babyId }: PhotoEdit): { next: string[]; removedPaths: string[] } {
  const removedPaths = removed.filter((p) => existing.includes(p) && isOwnPath(babyId, p));
  const newPaths = added.filter((p) => isOwnPath(babyId, p) && !existing.includes(p));
  return { next: [...existing.filter((p) => !removedPaths.includes(p)), ...newPaths], removedPaths };
}

/** Deletes files from Storage. Call only after the DB change succeeded; failures leave orphans, never lost data. */
export async function removeStorageFiles(supabase: Supabase, babyId: string, paths: readonly string[]): Promise<void> {
  const own = paths.filter((p) => isOwnPath(babyId, p));
  if (!own.length) return;
  const { error } = await supabase.storage.from(BUCKET).remove(own);
  if (error) console.error("removeStorageFiles: orphaned files", own, error.message);
}

interface RowPhotoUpdate {
  supabase: Supabase;
  table: "medications" | "measurements" | "quick_logs";
  id: string;
  fields: Record<string, unknown>;
  removed: readonly string[];
  added: readonly string[];
}

/** Updates a row's fields and photos together, then deletes the removed files (DB first, Storage second). */
export async function updateRowWithPhotos({ supabase, table, id, fields, removed, added }: RowPhotoUpdate): Promise<void> {
  // RLS scopes this to the user's babies: no row means missing or not a member.
  const { data: current, error: readError } = await supabase
    .from(table).select("baby_id, photo_paths").eq("id", id).maybeSingle();
  if (readError) throw new Error(readError.message);
  if (!current) throw new Error("Not found, or you don't have access to it.");

  const { next, removedPaths } = resolvePhotoEdit({
    existing: current.photo_paths ?? [], removed, added, babyId: current.baby_id,
  });
  const { data: updated, error } = await supabase
    .from(table).update({ ...fields, photo_paths: next }).eq("id", id).select("id");
  if (error) throw new Error(error.message);
  if (!updated?.length) throw new Error("Couldn't save: nothing was updated (it may have been deleted or you lack access).");

  await removeStorageFiles(supabase, current.baby_id, removedPaths);
}
