import type { createClient } from "@/lib/supabase/server";
import { TZ, TZ_OFFSET, todayStr, type Baby } from "@/lib/baby";
import { Card } from "@/components/ui";
import SleepControls from "@/components/SleepControls";
import { addDays, startOfDayIso } from "@/lib/quick-days";
import type { SleepRow } from "@/lib/sleep";

/** The Sleep quick action and summary: Start sleep / Sleeping since, last wake-up, and today's total. */
export default async function SleepCard({ supabase, baby }: {
  supabase: Awaited<ReturnType<typeof createClient>>; baby: Baby;
}) {
  const today = todayStr();
  const dayStartIso = startOfDayIso(today, TZ_OFFSET);
  const dayEndIso = startOfDayIso(addDays(today, 1), TZ_OFFSET);

  // Three small queries, run together: the open session, the last finished one, and today's sessions for the total.
  const [openRes, lastRes, todayRes] = await Promise.all([
    supabase.from("sleep_sessions").select("id,started_at").eq("baby_id", baby.id).is("ended_at", null).maybeSingle(),
    supabase.from("sleep_sessions").select("started_at,ended_at").eq("baby_id", baby.id).not("ended_at", "is", null)
      .order("ended_at", { ascending: false }).limit(1),
    supabase.from("sleep_sessions").select("started_at,ended_at").eq("baby_id", baby.id)
      .lt("started_at", dayEndIso).or(`ended_at.is.null,ended_at.gt.${dayStartIso}`),
  ]);

  return (
    <Card title="Sleep" icon="moon" tone="lav">
      <SleepControls
        open={(openRes.data as { id: string; started_at: string } | null) ?? null}
        last={(lastRes.data?.[0] as { started_at: string; ended_at: string } | undefined) ?? null}
        today={(todayRes.data ?? []) as SleepRow[]}
        dayStartIso={dayStartIso} dayEndIso={dayEndIso} timeZone={TZ}
      />
    </Card>
  );
}
