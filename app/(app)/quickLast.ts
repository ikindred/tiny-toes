import type { createClient } from "@/lib/supabase/server";
import { fmtLogTime } from "@/lib/baby";
import type { LastLoggedItem } from "@/components/LastLogged";
import { QUICK_KINDS } from "./quickKinds";

/** The latest log per one-tap kind (pee, poop, feed), with the time pre-formatted in the app timezone. */
export async function fetchLastLogged(
  supabase: Awaited<ReturnType<typeof createClient>>, babyId: string,
): Promise<LastLoggedItem[]> {
  const results = await Promise.all(QUICK_KINDS.map((k) => supabase.from("quick_logs").select("logged_at")
    .eq("baby_id", babyId).eq("kind", k.kind).order("logged_at", { ascending: false }).limit(1)));
  return QUICK_KINDS.map((k, i) => {
    const at: string | null = results[i].data?.[0]?.logged_at ?? null;
    return { kind: k.kind, label: k.label.toLowerCase(), at, timeLabel: at ? fmtLogTime(at) : null };
  });
}
