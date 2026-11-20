import type { createClient } from "@/lib/supabase/server";
import { DIAPER_CHANGE_KIND, DIAPER_CHANGE_OR_FILTER } from "@/lib/diaper";

/** What the Log now tiles show: when each kind was last logged, and whether the baby is asleep right now. */
export interface LogNowData {
  /** UTC ISO of the latest log per tile kind, or null (pee, poop, diaper_change, feed, milk) */
  last: Record<string, string | null>;
  openSleep: { id: string; started_at: string } | null;
  /** When the baby last woke up (the latest finished sleep), or null */
  lastWake: string | null;
}

const LAST_KINDS = ["pee", "poop", "feed", "milk"] as const;

/**
 * The latest log per kind, the last diaper change (a tagged pee/poop or a dry change; the definition lives in
 * lib/diaper.ts) and the sleep state. All queries run together, each selecting one column and one row.
 */
export async function fetchLogNow(
  supabase: Awaited<ReturnType<typeof createClient>>, babyId: string,
): Promise<LogNowData> {
  const [kinds, diaper, open, wake] = await Promise.all([
    Promise.all(LAST_KINDS.map((kind) => supabase.from("quick_logs").select("logged_at")
      .eq("baby_id", babyId).eq("kind", kind).order("logged_at", { ascending: false }).limit(1))),
    supabase.from("quick_logs").select("logged_at").eq("baby_id", babyId).or(DIAPER_CHANGE_OR_FILTER)
      .order("logged_at", { ascending: false }).limit(1),
    supabase.from("sleep_sessions").select("id,started_at").eq("baby_id", babyId).is("ended_at", null).maybeSingle(),
    supabase.from("sleep_sessions").select("ended_at").eq("baby_id", babyId).not("ended_at", "is", null)
      .order("ended_at", { ascending: false }).limit(1),
  ]);
  const last: Record<string, string | null> = { [DIAPER_CHANGE_KIND]: diaper.data?.[0]?.logged_at ?? null };
  LAST_KINDS.forEach((kind, i) => { last[kind] = kinds[i].data?.[0]?.logged_at ?? null; });
  return {
    last,
    openSleep: (open.data as { id: string; started_at: string } | null) ?? null,
    lastWake: (wake.data?.[0] as { ended_at: string } | undefined)?.ended_at ?? null,
  };
}
