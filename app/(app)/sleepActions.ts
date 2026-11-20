"use server";
import { revalidatePath } from "next/cache";
import { requireBabyFresh as requireBaby, TZ_OFFSET } from "@/lib/baby";
import { runAction, type ActionResult } from "@/lib/action-result";
import {
  SLEEP_MESSAGES, localInputToDate, planEditSleep, planStartSleep, planWakeUp, sleepDbMessage, type SleepRowWithId,
} from "@/lib/sleep";

type Supabase = Awaited<ReturnType<typeof requireBaby>>["supabase"];

const field = (f: FormData, name: string): string | null => {
  const value = f.get(name);
  return typeof value === "string" && value.trim() ? value.trim() : null;
};

/** An optional "at" time from the form: a datetime-local value in the app timezone, or null for "now". */
const optionalTime = (f: FormData, name: string): Date | null => {
  const value = field(f, name);
  return value ? localInputToDate(value, TZ_OFFSET) : null;
};

const revalidateSleep = () => { revalidatePath("/"); revalidatePath("/quick"); };

/** The baby's sessions that end after `since` (or are still open): everything a new time could overlap. */
async function sessionsEndingAfter(supabase: Supabase, babyId: string, since: Date): Promise<SleepRowWithId[]> {
  const { data, error } = await supabase.from("sleep_sessions").select("id,started_at,ended_at")
    .eq("baby_id", babyId).or(`ended_at.is.null,ended_at.gt.${since.toISOString()}`).limit(50);
  if (error) throw new Error(sleepDbMessage(error));
  return (data ?? []) as SleepRowWithId[];
}

/** Start sleeping now, or at an earlier time. */
export async function startSleep(f: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const { supabase, baby } = await requireBaby();
    const now = new Date();
    const requested = optionalTime(f, "at");
    const others = await sessionsEndingAfter(supabase, baby.id, requested ?? now);
    const startedAt = planStartSleep(now, requested, others);
    const { error } = await supabase.from("sleep_sessions").insert({ baby_id: baby.id, started_at: startedAt.toISOString() });
    if (error) throw new Error(sleepDbMessage(error));
    revalidateSleep();
  });
}

/** Wake up now, or at an earlier time. */
export async function wakeUp(f: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const { supabase, baby } = await requireBaby();
    const id = field(f, "id");
    if (!id) throw new Error(SLEEP_MESSAGES.notFound);
    const { data: session, error: readError } = await supabase.from("sleep_sessions").select("id,started_at,ended_at")
      .eq("id", id).maybeSingle();
    if (readError) throw new Error(sleepDbMessage(readError));
    if (!session) throw new Error(SLEEP_MESSAGES.notFound);

    const now = new Date();
    const others = await sessionsEndingAfter(supabase, baby.id, new Date(session.started_at));
    const endedAt = planWakeUp(session as SleepRowWithId, now, optionalTime(f, "at"), others);
    const { data, error } = await supabase.from("sleep_sessions").update({ ended_at: endedAt.toISOString() })
      .eq("id", id).is("ended_at", null).select("id");
    if (error) throw new Error(sleepDbMessage(error));
    if (!data?.length) throw new Error(SLEEP_MESSAGES.notOpen);
    revalidateSleep();
  });
}

/** Edit a session's start, end (empty = still sleeping) and note. */
export async function updateSleep(f: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const { supabase, baby } = await requireBaby();
    const id = field(f, "id");
    if (!id) throw new Error(SLEEP_MESSAGES.notFound);
    const startedAtInput = optionalTime(f, "started_at");
    if (!startedAtInput) throw new Error(SLEEP_MESSAGES.invalidTime);

    const now = new Date();
    const others = await sessionsEndingAfter(supabase, baby.id, startedAtInput);
    const { startedAt, endedAt } = planEditSleep(id, startedAtInput, optionalTime(f, "ended_at"), now, others);
    const { data, error } = await supabase.from("sleep_sessions").update({
      started_at: startedAt.toISOString(), ended_at: endedAt ? endedAt.toISOString() : null, note: field(f, "note"),
    }).eq("id", id).select("id");
    if (error) throw new Error(sleepDbMessage(error));
    if (!data?.length) throw new Error(SLEEP_MESSAGES.notFound);
    revalidateSleep();
  });
}

/** Delete a session (a mistaken entry, or a forgotten Start). */
export async function deleteSleep(f: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const { supabase } = await requireBaby();
    const id = field(f, "id");
    if (!id) throw new Error(SLEEP_MESSAGES.notFound);
    const { data, error } = await supabase.from("sleep_sessions").delete().eq("id", id).select("id");
    if (error) throw new Error(sleepDbMessage(error));
    if (!data?.length) throw new Error(SLEEP_MESSAGES.notFound);
    revalidateSleep();
  });
}
