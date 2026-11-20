import type { createClient } from "@/lib/supabase/server";
import { TZ, TZ_OFFSET, signUrls, startOfTodayIso, type Baby } from "@/lib/baby";
import { isShownOnToday, type MilkRowFields } from "@/lib/milk-rows";
import { fetchMemberNames } from "@/lib/members-server";
import { MILK_TRACE_SELECT, withEffectiveTrace } from "@/lib/milk-edit";
import { Card } from "@/components/ui";
import LogNow from "@/components/LogNow";
import QuickLogRow from "./QuickLogRow";
import { fetchLogNow } from "./quickLast";
import type { QuickLogRecord } from "./quickKinds";

/** Today's Quick log: one-tap buttons, the latest of each kind, and today's logs. */
export default async function QuickLogCard({ supabase, baby }: {
  supabase: Awaited<ReturnType<typeof createClient>>; baby: Baby;
}) {
  const [todayRes, logNow, memberNames] = await Promise.all([
    supabase.from("quick_logs").select(`*, ${MILK_TRACE_SELECT}`).eq("baby_id", baby.id)
      .gte("logged_at", startOfTodayIso()).order("logged_at", { ascending: false })
      .order("at", { referencedTable: "milk_events", ascending: true }).order("seq", { referencedTable: "milk_events", ascending: true }),
    fetchLogNow(supabase, baby.id),
    fetchMemberNames(supabase, baby.id),
  ]);
  // Today hides milk that is finished, discarded or expired (Quick notes still lists every batch).
  const now = new Date();
  const logs = withEffectiveTrace((todayRes.data ?? []) as unknown as QuickLogRecord[]).filter((l) => isShownOnToday(l as unknown as MilkRowFields, now, TZ_OFFSET));
  const urls = await signUrls(supabase, logs.flatMap((l) => l.photo_paths));

  return (
    <Card title="Quick log" icon="heart" tone="blush">
      <LogNow babyId={baby.id} timeZone={TZ} data={logNow} />
      <ul className="space-y-2">
        {logs.map((l) => (
          <QuickLogRow key={l.id} log={l} urls={urls} babyId={baby.id} returnTo="/" memberNames={memberNames} />
        ))}
        {todayRes.error && <li role="alert" className="text-sm font-bold text-berry-ink">Couldn&apos;t load today&apos;s notes. Please reload the page.</li>}
        {!logs.length && !todayRes.error && <li className="text-sm font-semibold text-muted">Nothing logged today yet.</li>}
      </ul>
    </Card>
  );
}
