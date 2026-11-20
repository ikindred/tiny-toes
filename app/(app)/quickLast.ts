import type { createClient } from "@/lib/supabase/server";
import { fmtLogTime } from "@/lib/baby";
import type { LastLoggedItem } from "@/components/LastLogged";
import { DIAPER_CHANGE_KIND, DIAPER_CHANGE_OR_FILTER } from "@/lib/diaper";
import { QUICK_KINDS } from "./quickKinds";

/**
 * The latest log per one-tap kind (pee, poop, feed), with the time pre-formatted in the app timezone, plus the last
 * diaper change: a tagged pee/poop or a dry change (the definition lives in lib/diaper.ts). All queries run together.
 */
export async function fetchLastLogged(
  supabase: Awaited<ReturnType<typeof createClient>>, babyId: string,
): Promise<LastLoggedItem[]> {
  const [results, diaper] = await Promise.all([
    Promise.all(QUICK_KINDS.map((k) => supabase.from("quick_logs").select("logged_at")
      .eq("baby_id", babyId).eq("kind", k.kind).order("logged_at", { ascending: false }).limit(1))),
    supabase.from("quick_logs").select("logged_at").eq("baby_id", babyId).or(DIAPER_CHANGE_OR_FILTER)
      .order("logged_at", { ascending: false }).limit(1),
  ]);
  const item = (kind: string, label: string, at: string | null): LastLoggedItem =>
    ({ kind, label, at, timeLabel: at ? fmtLogTime(at) : null });
  const byKind = new Map(QUICK_KINDS.map((k, i) => [k.kind, item(k.kind, k.label.toLowerCase(), results[i].data?.[0]?.logged_at ?? null)]));
  const lastDiaper = item(DIAPER_CHANGE_KIND, "diaper change", diaper.data?.[0]?.logged_at ?? null);
  // Same order as the buttons: pee, poop, diaper change, feed.
  return [byKind.get("pee")!, byKind.get("poop")!, lastDiaper, byKind.get("feed")!];
}
