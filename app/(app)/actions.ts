"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireBabyFresh as requireBaby, TZ, TZ_OFFSET, todayStr } from "@/lib/baby";
import { isOwnPath, removeStorageFiles, updateRowWithPhotos } from "@/lib/photos";
import type { MilkResult } from "@/lib/milk";
import { normalizeStepTime, validateStepTime } from "@/lib/milk-step-time";
import { cacheColumns, deriveBatch, isMilkEventKind, validateNewEvent, type MilkEventKind } from "@/lib/milk-lifecycle";
import { runAction, type ActionResult } from "@/lib/action-result";
import { parseFeedMilkForm, type FeedMilkOption } from "@/lib/feed-milk";
import { listFeedMilkOptions, loadMilkHistory, checkMilkLinksBeforeDelete, saveFeedMilk } from "@/lib/feed-milk-server";
import { diaperChangedFromEditForm } from "@/lib/diaper";
import { parseMedicationSchedule } from "@/lib/med-schedule";
import { parseAppointmentForm } from "@/lib/appointments";
import { parseMeasurementForm } from "@/lib/growth";
import { checkPhotoTotal } from "@/lib/photo-limit";

const s = (f: FormData, k: string) => {
  const v = f.get(k);
  return typeof v === "string" && v.trim() ? v.trim() : null;
};
const arr = (f: FormData, k: string): string[] => {
  try { const v = JSON.parse(s(f, k) || "[]"); return Array.isArray(v) ? v.filter((x) => typeof x === "string") : []; }
  catch { return []; }
};
const must = (err: { message: string } | null) => { if (err) throw new Error(err.message); };

export async function addEntry(f: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const { supabase, baby } = await requireBaby();
    const title = s(f, "title");
    if (!title) return;
    const kind = ["moment", "milestone", "concern"].includes(s(f, "kind") || "") ? s(f, "kind") : "moment";
    // Only this baby's files, and at most the per-entry limit (the database has the same guard).
    const photoPaths = arr(f, "photos").filter((p) => isOwnPath(baby.id, p));
    const total = checkPhotoTotal({ before: 0, removed: 0, added: photoPaths.length });
    if (!total.ok) throw new Error(total.message);
    const { error } = await supabase.from("entries").insert({
      baby_id: baby.id, kind, title, body: s(f, "body"),
      entry_date: s(f, "entry_date") || undefined, photo_paths: photoPaths,
    });
    must(error); revalidatePath("/diary"); revalidatePath("/");
  });
}

const KINDS = ["moment", "milestone", "concern"];
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Edits title/kind/date/body/photos in place. `resolved` is deliberately never written. */
export async function updateEntry(f: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const { supabase } = await requireBaby();
    const id = s(f, "id");
    const title = s(f, "title");
    const kind = s(f, "kind");
    const entryDate = s(f, "entry_date");
    if (!id) throw new Error("Missing entry id.");
    if (!title) throw new Error("Title is required.");
    if (!kind || !KINDS.includes(kind)) throw new Error("Invalid entry type.");
    if (!entryDate || !DATE_RE.test(entryDate)) throw new Error("Invalid date.");

    // RLS scopes this to the user's babies: no row means missing or not a member.
    const { data: current, error: readError } = await supabase
      .from("entries").select("baby_id, photo_paths").eq("id", id).maybeSingle();
    must(readError);
    if (!current) throw new Error("Entry not found, or you don't have access to it.");

    const folder = `${current.baby_id}/`;
    const isOwnPath = (p: string) => p.startsWith(folder) && !p.includes("..");
    const existing: string[] = current.photo_paths ?? [];
    // Only paths the row really holds can be removed; new paths must live in this baby's folder.
    const removed = arr(f, "removed").filter((p) => existing.includes(p) && isOwnPath(p));
    const added = arr(f, "photos").filter((p) => isOwnPath(p) && !existing.includes(p));
    const photoPaths = [...existing.filter((p) => !removed.includes(p)), ...added];
    // An entry may not end up over the limit; one that is already over it may only shrink.
    const total = checkPhotoTotal({ before: existing.length, removed: removed.length, added: added.length });
    if (!total.ok) throw new Error(total.message);

    const { data: updated, error } = await supabase.from("entries")
      .update({ kind, title, body: s(f, "body"), entry_date: entryDate, photo_paths: photoPaths })
      .eq("id", id).select("id");
    must(error);
    if (!updated?.length) throw new Error("Couldn't save: the entry was not updated (it may have been deleted or you lack access).");

    // Storage cleanup only after the DB write succeeded; a failure here leaves an orphan file, never a lost photo.
    if (removed.length) {
      const { error: removeError } = await supabase.storage.from("baby-media").remove(removed);
      if (removeError) console.error("updateEntry: orphaned files after save", removed, removeError.message);
    }
    revalidatePath("/diary"); revalidatePath(`/diary/${id}`); revalidatePath("/");
    redirect(`/diary/${id}`);
  });
}

export async function toggleResolved(f: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const { supabase } = await requireBaby();
    const id = s(f, "id"); if (!id) return;
    const resolved = s(f, "resolved") === "true";
    must((await supabase.from("entries").update({ resolved: !resolved }).eq("id", id)).error);
    revalidatePath("/diary"); revalidatePath(`/diary/${id}`);
  });
}

const FILE_COLUMN: Record<string, string> = {
  entries: "photo_paths", medications: "photo_paths", measurements: "photo_paths",
  quick_logs: "photo_paths", doctor_notes: "file_paths",
};

/** Deletes the row first; only if that succeeds are its files removed from Storage. */
async function deleteWithFiles(table: string, id: string) {
  const { supabase } = await requireBaby();
  const col = FILE_COLUMN[table];
  const { data: row } = col
    ? await supabase.from(table).select("*").eq("id", id).maybeSingle()
    : { data: null };
  const { error } = await supabase.from(table).delete().eq("id", id);
  must(error);
  if (row?.baby_id) await removeStorageFiles(supabase, row.baby_id, row[col] ?? []);
}

export async function deleteRow(f: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const table = s(f, "table"), id = s(f, "id");
    const allowed = ["entries", "measurements", "doctor_notes", "medications", "appointments"];
    if (!table || !id || !allowed.includes(table)) return;
    await deleteWithFiles(table, id);
    ["/", "/diary", "/growth", "/health", "/calendar"].forEach((p) => revalidatePath(p));
  });
}

export async function addMeasurement(f: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const { supabase, baby } = await requireBaby();
    const fields = parseMeasurementForm((name) => s(f, name), todayStr());
    must((await supabase.from("measurements").insert({
      baby_id: baby.id, ...fields, photo_paths: arr(f, "photos").filter((p) => isOwnPath(baby.id, p)),
    })).error);
    revalidatePath("/growth"); revalidatePath("/");
  });
}

export async function addDoctorNote(f: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const { supabase, baby } = await requireBaby();
    const summary = s(f, "summary"); if (!summary) return;
    must((await supabase.from("doctor_notes").insert({
      baby_id: baby.id, visit_date: s(f, "visit_date") || undefined,
      doctor: s(f, "doctor"), clinic: s(f, "clinic"), summary,
      instructions: s(f, "instructions"), file_paths: arr(f, "files"),
    })).error);
    revalidatePath("/health");
  });
}

export async function addMedication(f: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const { supabase, baby } = await requireBaby();
    const name = s(f, "name");
    if (!name) throw new Error("Name is required.");
    const schedule = parseMedicationSchedule((field) => s(f, field));
    must((await supabase.from("medications").insert({
      baby_id: baby.id, name, dose: s(f, "dose"), notes: s(f, "notes"), ...schedule,
      photo_paths: arr(f, "photos").filter((p) => isOwnPath(baby.id, p)),
    })).error);
    revalidatePath("/health"); revalidatePath("/");
  });
}

export async function stopMedication(f: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const { supabase } = await requireBaby();
    const id = s(f, "id"); if (!id) return;
    must((await supabase.from("medications").update({ active: false }).eq("id", id)).error);
    revalidatePath("/health"); revalidatePath("/");
  });
}

export async function logDose(f: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const { supabase, baby } = await requireBaby();
    const medication_id = s(f, "medication_id"), scheduled_for = s(f, "date"), scheduled_time = s(f, "time");
    if (!medication_id || !scheduled_for || !scheduled_time) return;
    const undo = s(f, "undo") === "true";
    if (undo) {
      must((await supabase.from("med_logs").delete()
        .eq("medication_id", medication_id).eq("scheduled_for", scheduled_for).eq("scheduled_time", scheduled_time)).error);
    } else {
      must((await supabase.from("med_logs").upsert(
        { medication_id, baby_id: baby.id, scheduled_for, scheduled_time },
        { onConflict: "medication_id,scheduled_for,scheduled_time" })).error);
    }
    revalidatePath("/"); revalidatePath("/health");
  });
}

export async function addAppointment(f: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const { supabase, baby } = await requireBaby();
    // The time is read as app-timezone wall-clock time (Asia/Manila by default, UTC+8 has no DST).
    const fields = parseAppointmentForm((name) => s(f, name), process.env.APP_TZ_OFFSET || "+08:00");
    must((await supabase.from("appointments").insert({
      baby_id: baby.id, title: fields.title, starts_at: fields.startsAt.toISOString(), location: fields.location, notes: fields.notes,
    })).error);
    revalidatePath("/calendar"); revalidatePath("/");
  });
}

export async function updateAppointment(f: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const { supabase } = await requireBaby();
    const id = requireId(f);
    const fields = parseAppointmentForm((name) => s(f, name), process.env.APP_TZ_OFFSET || "+08:00");
    const { data, error } = await supabase.from("appointments").update({
      title: fields.title, starts_at: fields.startsAt.toISOString(), location: fields.location, notes: fields.notes,
    }).eq("id", id).select("id");
    must(error);
    if (!data?.length) throw new Error("Couldn't save: this appointment may have been removed.");
    revalidatePath("/calendar"); revalidatePath("/");
  });
}

const LOCAL_DATETIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;

/** Reads a datetime-local value as app-timezone wall-clock time and returns the UTC instant. */
function localToIso(value: string | null): string {
  if (!value || !LOCAL_DATETIME.test(value)) throw new Error("Invalid date/time.");
  const d = new Date(`${value}:00${TZ_OFFSET}`);
  if (isNaN(d.getTime())) throw new Error("Invalid date/time.");
  return d.toISOString();
}

function requireId(f: FormData): string {
  const id = s(f, "id");
  if (!id) throw new Error("Missing id.");
  return id;
}

export async function updateMedication(f: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const { supabase } = await requireBaby();
    const id = requireId(f);
    const name = s(f, "name");
    if (!name) throw new Error("Name is required.");
    const schedule = parseMedicationSchedule((field) => s(f, field));
    await updateRowWithPhotos({
      supabase, table: "medications", id,
      fields: { name, dose: s(f, "dose"), notes: s(f, "notes"), ...schedule },
      removed: arr(f, "removed"), added: arr(f, "photos"),
    });
    revalidatePath("/health"); revalidatePath("/");
    redirect("/health");
  });
}

export async function updateMeasurement(f: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const { supabase } = await requireBaby();
    const id = requireId(f);
    const fields = parseMeasurementForm((name) => s(f, name), todayStr());
    await updateRowWithPhotos({
      supabase, table: "measurements", id, fields: { ...fields },
      removed: arr(f, "removed"), added: arr(f, "photos"),
    });
    revalidatePath("/growth"); revalidatePath("/");
  });
}

// Where quick-log forms send you back to: only "/" or /quick with a plain query string is accepted.
const RETURN_TO = /^\/(quick(\?[A-Za-z0-9=&_-]*)?)?$/;
const returnToPath = (f: FormData): string => {
  const value = s(f, "return_to");
  return value && RETURN_TO.test(value) ? value : "/";
};
const revalidateQuick = () => { revalidatePath("/"); revalidatePath("/quick"); };

export async function updateQuickLog(f: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const { supabase } = await requireBaby();
    const id = requireId(f);
    const diaperChanged = diaperChangedFromEditForm((name) => s(f, name));
    const loggedAt = localToIso(s(f, "logged_at"));
    // Milk first: a rule failure throws here and nothing on the feed is saved. Without the picker's fields this is a no-op.
    const milk = s(f, "milk_field") === "1"
      ? await saveFeedMilk(supabase, id, parseFeedMilkForm((name) => s(f, name)), new Date(loggedAt), (local) => new Date(localToIso(local)))
      : {};
    await updateRowWithPhotos({
      supabase, table: "quick_logs", id,
      // The "changed diaper" tag is only sent by pee and poop rows; for any other row the column is left alone.
      fields: {
        logged_at: loggedAt, note: s(f, "note"),
        ...(diaperChanged === undefined ? {} : { diaper_changed: diaperChanged }),
      },
      removed: arr(f, "removed"), added: arr(f, "photos"),
    });
    revalidateQuick();
    // The other edits are saved; only the milk change was refused, so say so instead of redirecting away.
    if (milk.blocked) throw new Error(`Saved, except the milk: ${milk.blocked}`);
    redirect(returnToPath(f));
  });
}

/** The usable milk batches for a feed at the given (local) time; called only when the "Milk used" row is opened. */
export async function loadFeedMilkOptions(loggedAtLocal: string): Promise<{ options: FeedMilkOption[] } | { error: string }> {
  const { supabase, baby } = await requireBaby();
  try {
    return { options: await listFeedMilkOptions(supabase, baby.id, new Date(localToIso(loggedAtLocal))) };
  } catch (e) {
    return { error: errorMessage(e) };
  }
}

export async function deleteQuickLog(f: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const { supabase } = await requireBaby();
    const id = requireId(f);
    // A feed that used milk gives it back first; a milk batch still used by feed notes is refused.
    await checkMilkLinksBeforeDelete(supabase, id);
    await deleteWithFiles("quick_logs", id);
    revalidateQuick();
  });
}

const errorMessage = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong.");

// The milk actions return { error } instead of throwing so the message survives production error masking.
// requireBaby() stays outside each try block because it signals redirects by throwing.

const MILK_RPC_ERRORS: Record<string, string> = {
  milk_changed: "This milk was just updated somewhere else. Reload and try again.",
  milk_not_found: "This milk note no longer exists.",
  milk_not_allowed: "You can't add milk for this baby.",
  milk_cannot_undo_first: "The first step can't be undone. Delete the entry instead.",
  milk_step_before_previous: "That time is earlier than the previous step.",
  milk_step_in_future: "Can't be in the future",
};

/** A readable message for a failed milk function call; database details never reach the screen. */
function milkRpcMessage(error: { message: string }): string {
  const code = Object.keys(MILK_RPC_ERRORS).find((c) => error.message.includes(c));
  return code ? MILK_RPC_ERRORS[code] : "Couldn't update this milk note. Please try again.";
}

const MILK_START_LOCATIONS = ["room", "fridge", "freezer"] as const;

/** Creates a batch: a pumped step at the given time, plus a move step when it starts in the fridge or freezer. */
export async function addMilkLog(f: FormData): Promise<MilkResult> {
  const { supabase, baby } = await requireBaby();
  try {
    const type = s(f, "milk_type");
    if (type !== "breast" && type !== "formula") throw new Error("Choose breast milk or formula.");
    const location = s(f, "milk_location") ?? "room";
    if (!(MILK_START_LOCATIONS as readonly string[]).includes(location)) throw new Error("Choose where the milk is kept.");

    const loggedAt = new Date(localToIso(s(f, "logged_at")));
    // Never trust the client's date: a "time pumped" in the future would push discard-by days out.
    const pumpedCheck = validateStepTime({ at: loggedAt, previous: null, now: new Date(), timeZone: TZ });
    if (!pumpedCheck.ok) throw new Error(pumpedCheck.message);

    const kinds: MilkEventKind[] = ["pumped", ...(location === "fridge" ? ["moved_fridge" as const] : location === "freezer" ? ["moved_freezer" as const] : [])];
    const events = kinds.map((kind) => ({ kind, at: loggedAt }));
    const batch = deriveBatch(type, events, TZ_OFFSET); // throws if the rules reject it (e.g. formula in the freezer)

    const { error } = await supabase.rpc("milk_create_batch", {
      p_baby: baby.id, p_type: type, p_logged_at: loggedAt.toISOString(), p_note: s(f, "note"),
      p_photo_paths: arr(f, "photos").filter((p) => isOwnPath(baby.id, p)),
      p_events: events.map((e) => ({ kind: e.kind, at: e.at.toISOString() })),
      p_cache: cacheColumns(batch),
    });
    if (error) throw new Error(milkRpcMessage(error));
    revalidateQuick();
    return { ok: true };
  } catch (e) {
    return { error: errorMessage(e) };
  }
}

/**
 * Appends a step (Move to fridge, Freeze, Thaw, Warm, Leftover, Finished, Discarded). The time defaults to now and
 * may be an earlier time; the rules module decides whether it is allowed and what the new discard-by is.
 */
export async function addMilkEvent(f: FormData): Promise<MilkResult> {
  const { supabase } = await requireBaby();
  try {
    const id = requireId(f);
    const kind = s(f, "kind");
    if (!isMilkEventKind(kind) || kind === "pumped") throw new Error("Choose a valid step.");
    const now = new Date();
    const history = await loadMilkHistory(supabase, id);

    // The step's time: not before the step it follows (equal is fine) and not in the future, with the same wording as the picker.
    const lastEvent = history.events.at(-1);
    const previous = lastEvent ? { kind: lastEvent.kind, at: lastEvent.at, type: history.type } : null;
    const at = normalizeStepTime(s(f, "at") ? new Date(localToIso(s(f, "at"))) : now, previous);
    const check = validateStepTime({ at, previous, now, timeZone: TZ });
    if (!check.ok) throw new Error(check.message);
    const batch = validateNewEvent(history.type, history.events, { kind, at }, now, TZ_OFFSET);

    const { error } = await supabase.rpc("milk_append_event", {
      p_milk: id, p_kind: kind, p_at: at.toISOString(), p_note: null,
      p_expected_last: history.events.at(-1)?.id ?? null, p_cache: cacheColumns(batch),
    });
    if (error) throw new Error(milkRpcMessage(error));
    revalidateQuick();
    return { ok: true };
  } catch (e) {
    return { error: errorMessage(e) };
  }
}

/** Voids the latest step (never the first pumped one) and recomputes the batch from what remains. */
export async function undoMilkEvent(f: FormData): Promise<MilkResult> {
  const { supabase } = await requireBaby();
  try {
    const id = requireId(f);
    const history = await loadMilkHistory(supabase, id);
    if (history.events.length < 2) throw new Error("The first step can't be undone. Delete the entry instead.");
    const batch = deriveBatch(history.type, history.events.slice(0, -1), TZ_OFFSET);

    const { error } = await supabase.rpc("milk_void_last_event", {
      p_milk: id, p_expected_last: history.events.at(-1)!.id, p_cache: cacheColumns(batch),
    });
    if (error) throw new Error(milkRpcMessage(error));
    revalidateQuick();
    return { ok: true };
  } catch (e) {
    return { error: errorMessage(e) };
  }
}

const AVATAR_FILE_PREFIX = "avatar-";

/** Points the baby's profile photo at an already-uploaded file; the previous file is deleted only after the DB update. */
export async function setBabyAvatar(path: string): Promise<ActionResult> {
  const { supabase, baby } = await requireBaby();
  try {
    if (typeof path !== "string" || !isOwnPath(baby.id, path) || !path.startsWith(`${baby.id}/${AVATAR_FILE_PREFIX}`)) {
      throw new Error("That photo doesn't belong to this baby.");
    }
    const previous = baby.avatar_path;
    const { data, error } = await supabase.from("babies").update({ avatar_path: path }).eq("id", baby.id).select("id");
    must(error);
    if (!data?.length) throw new Error("Couldn't save the photo: you may not have access to this baby.");
    if (previous && previous !== path) await removeStorageFiles(supabase, baby.id, [previous]);
    revalidatePath("/", "layout");
    return { ok: true };
  } catch (e) {
    return { error: errorMessage(e) };
  }
}

/** Clears the profile photo, then deletes its file (DB first, Storage second). */
export async function removeBabyAvatar(): Promise<ActionResult> {
  const { supabase, baby } = await requireBaby();
  try {
    const previous = baby.avatar_path;
    if (!previous) return { ok: true };
    const { data, error } = await supabase.from("babies").update({ avatar_path: null }).eq("id", baby.id).select("id");
    must(error);
    if (!data?.length) throw new Error("Couldn't remove the photo: you may not have access to this baby.");
    await removeStorageFiles(supabase, baby.id, [previous]);
    revalidatePath("/", "layout");
    return { ok: true };
  } catch (e) {
    return { error: errorMessage(e) };
  }
}
