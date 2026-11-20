import { Suspense } from "react";
import { TZ, TZ_OFFSET, requireBaby, signUrls, todayStr } from "@/lib/baby";
import { dateInZone } from "@/lib/age";
import { DAYS_PER_PAGE, MAX_PAGES, parsePages, quickHref, startOfDayIso, windowStartYmd, type QuickFilter } from "@/lib/quick-days";
import { parseInitialFilter } from "@/lib/quick-filter";
import { MILK_TRACE_SELECT, withEffectiveTrace } from "@/lib/milk-edit";
import { Card } from "@/components/ui";
import { fetchMemberNames } from "@/lib/members-server";
import QuickHistoryView, { type HistoryRow } from "@/components/QuickHistoryView";
import { CardSkeleton } from "@/components/Skeletons";
import LogNow from "@/components/LogNow";
import QuickLogRow from "../QuickLogRow";
import MilkWatchCard from "../MilkWatchCard";
import SleepCard from "../SleepCard";
import SleepRow, { type SleepHistoryItem } from "../SleepRow";
import { dailySleepTotals } from "@/lib/sleep";
import { fetchLogNow } from "../quickLast";
import type { QuickLogRecord } from "../quickKinds";

/** "Log now": the one-tap buttons and the latest of each kind. */
async function LogNowCard() {
  const { supabase, baby } = await requireBaby();
  const logNow = await fetchLogNow(supabase, baby.id);
  return (
    <>
      <div className="md:col-span-2">
        <Card title="Quick log" icon="quick" tone="blush">
          <LogNow babyId={baby.id} timeZone={TZ} data={logNow} />
        </Card>
      </div>

    </>
  );
}

async function SleepSection() {
  const { supabase, baby } = await requireBaby();
  return <SleepCard supabase={supabase} baby={baby} />;
}

async function MilkSection() {
  const { supabase, baby } = await requireBaby();
  return (
    <>
      <div className="md:col-span-2">
        <MilkWatchCard supabase={supabase} baby={baby} />
      </div>

    </>
  );
}

/**
 * The day-by-day history for the window: every kind, fetched once. The filter chips work on the client (see
 * QuickHistoryView), so changing the filter never comes back here.
 */
async function QuickHistory({ pages, initialFilter }: { pages: number; initialFilter: QuickFilter | null }) {
  const { supabase, baby } = await requireBaby();

  const today = todayStr();
  const windowStartIso = startOfDayIso(windowStartYmd(today, pages), TZ_OFFSET);
  const [historyRes, olderRes, sleepRes, olderSleepRes, memberNames] = await Promise.all([
    supabase.from("quick_logs").select(`*, ${MILK_TRACE_SELECT}`).eq("baby_id", baby.id)
      .gte("logged_at", windowStartIso).order("logged_at", { ascending: false })
      .order("at", { referencedTable: "milk_events", ascending: true }).order("seq", { referencedTable: "milk_events", ascending: true }),
    supabase.from("quick_logs").select("id").eq("baby_id", baby.id).lt("logged_at", windowStartIso).limit(1),
    supabase.from("sleep_sessions").select("id,started_at,ended_at,note").eq("baby_id", baby.id)
      .gte("started_at", windowStartIso).order("started_at", { ascending: false }),
    supabase.from("sleep_sessions").select("id").eq("baby_id", baby.id).lt("started_at", windowStartIso).limit(1),
    fetchMemberNames(supabase, baby.id),
  ]);

  const sleepItems: SleepHistoryItem[] = (sleepRes.data ?? []).map((s) => ({
    id: s.id, kind: "sleep", logged_at: s.started_at, started_at: s.started_at, ended_at: s.ended_at, note: s.note,
  }));
  const logs = withEffectiveTrace((historyRes.data ?? []) as unknown as QuickLogRecord[]);
  const urls = await signUrls(supabase, logs.flatMap((l) => l.photo_paths));
  const merged = [...logs, ...sleepItems].sort((a, b) => new Date(b.logged_at).getTime() - new Date(a.logged_at).getTime());
  const days = [...new Set(merged.map((l) => dateInZone(new Date(l.logged_at), TZ)))];
  const sleepMinutesByDay = Object.fromEntries(
    dailySleepTotals(sleepItems, days, TZ_OFFSET, new Date()).map((t) => [t.day, t.minutes]),
  );
  const hasOlder = ((olderRes.data?.length ?? 0) > 0 || (olderSleepRes.data?.length ?? 0) > 0) && pages < MAX_PAGES;
  // Edits come back to /quick; the view puts the current filter back into the URL.
  const returnTo = quickHref({ kind: null, pages });

  // Rows are rendered here (they are server components) and handed over with just enough data to filter and group.
  const rows: HistoryRow[] = merged.map((l) => ({
    id: l.id, kind: l.kind, logged_at: l.logged_at, diaper_changed: (l as QuickLogRecord).diaper_changed ?? null,
    node: l.kind === "sleep"
      ? <SleepRow session={l as SleepHistoryItem} />
      : <QuickLogRow log={l as QuickLogRecord} urls={urls} babyId={baby.id} returnTo={returnTo} memberNames={memberNames} />,
  }));

  return (
    <QuickHistoryView rows={rows} sleepMinutesByDay={sleepMinutesByDay} today={today} timeZone={TZ} pages={pages}
      daysShown={pages * DAYS_PER_PAGE} hasOlder={hasOlder} hasError={Boolean(historyRes.error)} initialFilter={initialFilter} />
  );
}

/**
 * The page returns at once. "Log now", Milk watch and the history each load in their own Suspense boundary, so
 * their queries run together instead of one waiting on another, and the filter chips show immediately.
 */
export default async function QuickNotes({ searchParams }: {
  searchParams: Promise<{ kind?: string; pages?: string }>;
}) {
  const { kind: rawKind, pages: rawPages } = await searchParams;
  const initialFilter = parseInitialFilter(rawKind);
  const pages = parsePages(rawPages);

  return (
    <>
      <Suspense fallback={<CardSkeleton icon="quick" rows={3} wide />}><LogNowCard /></Suspense>
      <Suspense fallback={<CardSkeleton icon="milk" rows={1} wide />}><MilkSection /></Suspense>
      <div className="md:col-span-2">
        <Suspense fallback={<CardSkeleton icon="moon" rows={1} />}><SleepSection /></Suspense>
      </div>

      {/* No key on this boundary: changing pages (Show older) keeps the list on screen while the next days load. */}
      <Suspense fallback={<CardSkeleton icon="quick" rows={3} wide />}>
        <QuickHistory pages={pages} initialFilter={initialFilter} />
      </Suspense>
    </>
  );
}
