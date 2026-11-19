import type { createClient } from "@/lib/supabase/server";
import { signUrls, startOfTodayIso, type Baby } from "@/lib/baby";
import { Card } from "@/components/ui";
import LastLogged from "@/components/LastLogged";
import QuickLogButtons from "./QuickLogButtons";
import QuickLogRow from "./QuickLogRow";
import { fetchLastLogged } from "./quickLast";
import type { QuickLogRecord } from "./quickKinds";

/** Today's Quick log: one-tap buttons, the latest of each kind, and today's logs. */
export default async function QuickLogCard({ supabase, baby, editId }: {
  supabase: Awaited<ReturnType<typeof createClient>>; baby: Baby; editId?: string;
}) {
  const [todayRes, lastItems] = await Promise.all([
    supabase.from("quick_logs").select("*").eq("baby_id", baby.id)
      .gte("logged_at", startOfTodayIso()).order("logged_at", { ascending: false }),
    fetchLastLogged(supabase, baby.id),
  ]);
  const logs = (todayRes.data ?? []) as QuickLogRecord[];
  const urls = await signUrls(supabase, logs.flatMap((l) => l.photo_paths));

  return (
    <Card title="Quick log" icon="heart" tone="blush">
      <QuickLogButtons babyId={baby.id} returnTo="/" />
      <LastLogged items={lastItems} />
      <ul className="space-y-2">
        {logs.map((l) => (
          <QuickLogRow key={l.id} log={l} urls={urls} babyId={baby.id} editId={editId} returnTo="/" />
        ))}
        {!logs.length && <li className="text-sm font-semibold text-muted">Nothing logged today yet.</li>}
      </ul>
    </Card>
  );
}
