import { Suspense } from "react";
import Link from "next/link";
import { TZ, TZ_OFFSET, requireBaby, signUrls, todayStr } from "@/lib/baby";
import { dateInZone } from "@/lib/age";
import {
  DAYS_PER_PAGE, MAX_PAGES, dayHeading, formatDayCounts, groupLogsByDay, isQuickFilter, parsePages, quickHref,
  startOfDayIso, windowStartYmd, type QuickFilter,
} from "@/lib/quick-days";
import { Card, chipCls } from "@/components/ui";
import { CardSkeleton } from "@/components/Skeletons";
import LogNow from "@/components/LogNow";
import ShowOlderLink from "@/components/ShowOlderLink";
import QuickLogRow from "../QuickLogRow";
import MilkWatchCard from "../MilkWatchCard";
import SleepCard from "../SleepCard";
import SleepRow, { type SleepHistoryItem } from "../SleepRow";
import { dailySleepTotals, formatSleepDuration } from "@/lib/sleep";
import { fetchLogNow } from "../quickLast";
import type { QuickLogRecord } from "../quickKinds";

const FILTERS: { kind: QuickFilter | null; label: string }[] = [
  { kind: null, label: "All" },
  { kind: "pee", label: "Pee" },
  { kind: "poop", label: "Poop" },
  { kind: "sleep", label: "Sleep" },
  { kind: "feed", label: "Feed" },
  { kind: "milk", label: "Milk" },
];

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

/** The day-by-day history for the chosen filter and window. */
async function QuickHistory({ kind, pages }: { kind: QuickFilter | null; pages: number }) {
  const { supabase, baby } = await requireBaby();

  const today = todayStr();
  const windowStartIso = startOfDayIso(windowStartYmd(today, pages), TZ_OFFSET);
  const emptyLogs = Promise.resolve({ data: [] as unknown[], error: null });
  // Sleep sessions live in their own table: the Sleep filter shows only them, no filter shows both, other filters none.
  const showsLogs = kind !== "sleep";
  const showsSleep = kind === null || kind === "sleep";
  let history = supabase.from("quick_logs").select("*, milk_events!milk_id(kind,at,note,voided_at,seq)").eq("baby_id", baby.id)
    .gte("logged_at", windowStartIso).order("logged_at", { ascending: false })
    .order("at", { referencedTable: "milk_events", ascending: true }).order("seq", { referencedTable: "milk_events", ascending: true });
  let older = supabase.from("quick_logs").select("id").eq("baby_id", baby.id).lt("logged_at", windowStartIso).limit(1);
  if (kind && kind !== "sleep") {
    history = history.eq("kind", kind);
    older = older.eq("kind", kind);
  }
  const sleepQuery = showsSleep
    ? supabase.from("sleep_sessions").select("id,started_at,ended_at,note").eq("baby_id", baby.id)
      .gte("started_at", windowStartIso).order("started_at", { ascending: false })
    : Promise.resolve({ data: [] as { id: string; started_at: string; ended_at: string | null; note: string | null }[] });
  const olderSleep = kind === "sleep"
    ? supabase.from("sleep_sessions").select("id").eq("baby_id", baby.id).lt("started_at", windowStartIso).limit(1)
    : Promise.resolve({ data: [] as { id: string }[] });
  const [historyRes, olderRes, sleepRes, olderSleepRes] = await Promise.all([
    showsLogs ? history : emptyLogs, showsLogs ? older : emptyLogs, sleepQuery, olderSleep,
  ]);

  const sleepItems: SleepHistoryItem[] = (sleepRes.data ?? []).map((s) => ({
    id: s.id, kind: "sleep", logged_at: s.started_at, started_at: s.started_at, ended_at: s.ended_at, note: s.note,
  }));
  const logs = (historyRes.data ?? []) as QuickLogRecord[];
  const urls = await signUrls(supabase, logs.flatMap((l) => l.photo_paths));
  const merged = [...logs, ...sleepItems].sort((a, b) => new Date(b.logged_at).getTime() - new Date(a.logged_at).getTime());
  const days = groupLogsByDay(merged, (loggedAt) => dateInZone(new Date(loggedAt), TZ));
  const sleepByDay = new Map(
    dailySleepTotals(sleepItems, days.map((g) => g.day), TZ_OFFSET, new Date()).map((t) => [t.day, t.minutes]),
  );
  const hasOlder = ((olderRes.data?.length ?? 0) > 0 || (olderSleepRes.data?.length ?? 0) > 0) && pages < MAX_PAGES;
  // Edits and deletes come back to the same filter and page; logging a new note clears the filter (see addQuickLog).
  const returnTo = quickHref({ kind, pages });

  return (
    <>
      {days.map((group) => {
        const sleepMinutes = sleepByDay.get(group.day) ?? 0;
        const counts = [
          formatDayCounts(group.counts, group.diaperChanges),
          sleepMinutes > 0 ? `Slept ${formatSleepDuration(sleepMinutes * 60_000)}` : "",
        ].filter(Boolean).join(" · ");
        return (
          <div key={group.day} className="md:col-span-2">
            <Card title={dayHeading(group.day, today)} icon="quick" tone="sky">
              {counts && <p className="text-[13px] font-bold text-muted">{counts}</p>}
              <ul className="space-y-2">
                {group.logs.map((l) => (
                  l.kind === "sleep"
                    ? <SleepRow key={l.id} session={l as SleepHistoryItem} />
                    : <QuickLogRow key={l.id} log={l as QuickLogRecord} urls={urls} babyId={baby.id} returnTo={returnTo} />
                ))}
              </ul>
            </Card>
          </div>
        );
      })}

      {"error" in historyRes && historyRes.error && (
        <p role="alert" className="py-6 text-center text-sm font-bold text-berry-ink md:col-span-2">
          Couldn&apos;t load these notes. Please reload the page.
        </p>
      )}
      {!days.length && !("error" in historyRes && historyRes.error) && (
        <p className="py-6 text-center text-sm font-semibold text-muted md:col-span-2">
          {kind ? `No ${kind} notes in the last ${pages * DAYS_PER_PAGE} days.` : "Nothing logged yet."}
        </p>
      )}

      {hasOlder && (
        <div className="flex justify-center md:col-span-2">
          <ShowOlderLink href={quickHref({ kind, pages: pages + 1 })} />
        </div>
      )}
    </>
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
  const kind = isQuickFilter(rawKind) ? rawKind : null;
  const pages = parsePages(rawPages);

  return (
    <>
      <Suspense fallback={<CardSkeleton icon="quick" rows={3} wide />}><LogNowCard /></Suspense>
      <Suspense fallback={<CardSkeleton icon="milk" rows={1} wide />}><MilkSection /></Suspense>
      <div className="md:col-span-2">
        <Suspense fallback={<CardSkeleton icon="moon" rows={1} />}><SleepSection /></Suspense>
      </div>

      {/* Scrolls sideways when the chips don't fit; the fade on the right edge hints at more, and the last chip has room. */}
      <div className="relative md:col-span-2">
        <nav aria-label="Filter by type" className="flex gap-2 overflow-x-auto pb-2 pr-10">
          {FILTERS.map((f) => (
            <Link key={f.label} href={quickHref({ kind: f.kind, pages: 1 })} aria-current={kind === f.kind ? "page" : undefined}
              className={`${chipCls(kind === f.kind)} flex-none whitespace-nowrap`}>
              {f.label}
            </Link>
          ))}
        </nav>
        <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-0 w-10 bg-gradient-to-l from-ground to-transparent" />
      </div>
      <p className="px-1.5 text-xs font-semibold text-muted md:col-span-2">Showing the last {pages * DAYS_PER_PAGE} days</p>

      <Suspense key={`${kind ?? "all"}-${pages}`} fallback={<CardSkeleton icon="quick" rows={3} wide />}>
        <QuickHistory kind={kind} pages={pages} />
      </Suspense>
    </>
  );
}
