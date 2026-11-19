"use server";
import { revalidatePath } from "next/cache";
import { requireBaby } from "@/lib/baby";

const s = (f: FormData, k: string) => {
  const v = f.get(k);
  return typeof v === "string" && v.trim() ? v.trim() : null;
};
const n = (f: FormData, k: string) => {
  const v = s(f, k);
  return v === null || isNaN(Number(v)) ? null : Number(v);
};
const arr = (f: FormData, k: string): string[] => {
  try { const v = JSON.parse(s(f, k) || "[]"); return Array.isArray(v) ? v.filter((x) => typeof x === "string") : []; }
  catch { return []; }
};
const must = (err: { message: string } | null) => { if (err) throw new Error(err.message); };

export async function addEntry(f: FormData) {
  const { supabase, baby } = await requireBaby();
  const title = s(f, "title");
  if (!title) return;
  const kind = ["moment", "milestone", "concern"].includes(s(f, "kind") || "") ? s(f, "kind") : "moment";
  const { error } = await supabase.from("entries").insert({
    baby_id: baby.id, kind, title, body: s(f, "body"),
    entry_date: s(f, "entry_date") || undefined, photo_paths: arr(f, "photos"),
  });
  must(error); revalidatePath("/diary"); revalidatePath("/");
}

export async function toggleResolved(f: FormData) {
  const { supabase } = await requireBaby();
  const id = s(f, "id"); if (!id) return;
  const resolved = s(f, "resolved") === "true";
  must((await supabase.from("entries").update({ resolved: !resolved }).eq("id", id)).error);
  revalidatePath("/diary");
}

export async function deleteRow(f: FormData) {
  const { supabase } = await requireBaby();
  const table = s(f, "table"), id = s(f, "id");
  const allowed = ["entries", "measurements", "doctor_notes", "medications", "appointments"];
  if (!table || !id || !allowed.includes(table)) return;
  // best-effort remove attached files
  const col = table === "entries" ? "photo_paths" : table === "doctor_notes" ? "file_paths" : null;
  if (col) {
    const { data } = await supabase.from(table).select(col).eq("id", id).single();
    const paths = (data as Record<string, string[]> | null)?.[col];
    if (paths?.length) await supabase.storage.from("baby-media").remove(paths);
  }
  must((await supabase.from(table).delete().eq("id", id)).error);
  ["/", "/diary", "/growth", "/health", "/calendar"].forEach((p) => revalidatePath(p));
}

export async function addMeasurement(f: FormData) {
  const { supabase, baby } = await requireBaby();
  const weight_kg = n(f, "weight_kg"), height_cm = n(f, "height_cm"), head_cm = n(f, "head_cm");
  if (weight_kg === null && height_cm === null && head_cm === null) return;
  must((await supabase.from("measurements").insert({
    baby_id: baby.id, measured_on: s(f, "measured_on") || undefined,
    weight_kg, height_cm, head_cm, note: s(f, "note"),
  })).error);
  revalidatePath("/growth"); revalidatePath("/");
}

export async function addDoctorNote(f: FormData) {
  const { supabase, baby } = await requireBaby();
  const summary = s(f, "summary"); if (!summary) return;
  must((await supabase.from("doctor_notes").insert({
    baby_id: baby.id, visit_date: s(f, "visit_date") || undefined,
    doctor: s(f, "doctor"), clinic: s(f, "clinic"), summary,
    instructions: s(f, "instructions"), file_paths: arr(f, "files"),
  })).error);
  revalidatePath("/health");
}

export async function addMedication(f: FormData) {
  const { supabase, baby } = await requireBaby();
  const name = s(f, "name"); if (!name) return;
  const times = (s(f, "times") || "").split(",").map((t) => t.trim()).filter((t) => /^\d{2}:\d{2}$/.test(t)).sort();
  must((await supabase.from("medications").insert({
    baby_id: baby.id, name, dose: s(f, "dose"), times,
    start_date: s(f, "start_date") || undefined, end_date: s(f, "end_date"), notes: s(f, "notes"),
  })).error);
  revalidatePath("/health"); revalidatePath("/");
}

export async function stopMedication(f: FormData) {
  const { supabase } = await requireBaby();
  const id = s(f, "id"); if (!id) return;
  must((await supabase.from("medications").update({ active: false }).eq("id", id)).error);
  revalidatePath("/health"); revalidatePath("/");
}

export async function logDose(f: FormData) {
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
}

export async function addAppointment(f: FormData) {
  const { supabase, baby } = await requireBaby();
  const title = s(f, "title"), date = s(f, "date"), time = s(f, "time") || "09:00";
  if (!title || !date) return;
  // interpret as app timezone (Asia/Manila by default, UTC+8 has no DST)
  const offset = process.env.APP_TZ_OFFSET || "+08:00";
  must((await supabase.from("appointments").insert({
    baby_id: baby.id, title, starts_at: new Date(`${date}T${time}:00${offset}`).toISOString(),
    location: s(f, "location"), notes: s(f, "notes"),
  })).error);
  revalidatePath("/calendar"); revalidatePath("/");
}
