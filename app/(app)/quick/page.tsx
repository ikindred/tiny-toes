import { Suspense } from "react";
import Link from "next/link";
import { TZ, TZ_OFFSET, requireBaby, signUrls, todayStr } from "@/lib/baby";
import { dateInZone } from "@/lib/age";
import {
  DAYS_PER_PAGE, MAX_PAGES, dayHeading, formatDayCounts, groupLogsByDay, isQuickKind, parsePages, quickHref,
  startOfDayIso, windowStartYmd, type QuickKind,
} from "@/lib/quick-days";
import { Card, chipCls } from "@/components/ui";
import { CardSkeleton } from "@/components/Skeletons";
import LastLogged from "@/components/LastLogged";
import ShowOlderLink from "@/components/ShowOlderLink";
import QuickLogButtons from "../QuickLogButtons";
import QuickLogRow from "../QuickLogRow";
import MilkWatchCard from "../MilkWatchCard";
import { fetchLastLogged } from "../quickLast";
import type { QuickLogRecord } from "../quickKinds";

const FILTERS: { kind: QuickKind | null; label: string }[] = [
  { kind: null, label: "All" },
  { kind: "pee", label: "Pee" },
  { kind: "poop", label: "Poop" },
  { kind: "feed", label: "Feed" },
  { kind: "milk", label: "Milk" },
];

/** "Log now": the one-tap buttons and the latest of each kind. */
async function LogNowCard() {
  const { supabase, baby } = await requireBaby();
  const lastItems = await fetchLastLogged(supabase, baby.id);
  return (
    <>
      <div className="md:col-span-2">
        <Card title="Log now" icon="quick" tone="blush">
          <QuickLogButtons babyId={baby.id} returnTo="/quick" />
          <LastLogged items={lastItems} />
        </Card>
      </div>

    </>
  );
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
async function QuickHistory({ kind, pages, edit }: { kind: QuickKind | null; pages: number; edit?: string }) {
  const { supabase, baby } = await requireBaby();

  const today = todayStr();
  const windowStartIso = startOfDayIso(windowStartYmd(today, pages), TZ_OFFSET);
  let history = supabase.from("quick_logs").select("*").eq("baby_id", baby.id)
    .gte("logged_at", windowStartIso).order("logged_at", { ascending: false });
  let older = supabase.from("quick_logs").select("id").eq("baby_id", baby.id).lt("logged_at", windowStartIso).limit(1);
  if (kind) {
    history = history.eq("kind", kind);
    older = older.eq("kind", kind);
  }
  const [historyRes, olderRes] = await Promise.all([history, older]);

  const logs = (historyRes.data ?? []) as QuickLogRecord[];
  const urls = await signUrls(supabase, logs.flatMap((l) => l.photo_paths));
  const days = groupLogsByDay(logs, (loggedAt) => dateInZone(new Date(loggedAt), TZ));
  const hasOlder = (olderRes.data?.length ?? 0) > 0 && pages < MAX_PAGES;
  // Edits and deletes come back to the same filter and page; logging a new note clears the filter (see addQuickLog).
  const returnTo = quickHref({ kind, pages });

  return (
    <>
      {days.map((group) => {
        const counts = formatDayCounts(group.counts, group.diaperChanges);
        return (
          <div key={group.day} className="md:col-span-2">
            <Card title={dayHeading(group.day, today)} icon="quick" tone="sky">
              {counts && <p className="text-[13px] font-bold text-muted">{counts}</p>}
              <ul className="space-y-2">
                {group.logs.map((l) => (
                  <QuickLogRow key={l.id} log={l} urls={urls} babyId={baby.id} editId={edit} returnTo={returnTo} />
                ))}
              </ul>
            </Card>
          </div>
        );
      })}

      {!days.length && (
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
  searchParams: Promise<{ kind?: string; pages?: string; edit?: string }>;
}) {
  const { kind: rawKind, pages: rawPages, edit } = await searchParams;
  const kind = isQuickKind(rawKind) ? rawKind : null;
  const pages = parsePages(rawPages);

  return (
    <>
      <Suspense fallback={<CardSkeleton icon="quick" rows={3} wide />}><LogNowCard /></Suspense>
      <Suspense fallback={<CardSkeleton icon="milk" rows={1} wide />}><MilkSection /></Suspense>

      <nav aria-label="Filter by type" className="flex gap-2 overflow-x-auto pb-1 md:col-span-2">
        {FILTERS.map((f) => (
          <Link key={f.label} href={quickHref({ kind: f.kind, pages: 1 })} aria-current={kind === f.kind ? "page" : undefined}
            className={chipCls(kind === f.kind)}>
            {f.label}
          </Link>
        ))}
      </nav>
      <p className="px-1.5 text-xs font-semibold text-muted md:col-span-2">Showing the last {pages * DAYS_PER_PAGE} days</p>

      <Suspense key={`${kind ?? "all"}-${pages}`} fallback={<CardSkeleton icon="quick" rows={3} wide />}>
        <QuickHistory kind={kind} pages={pages} edit={edit} />
      </Suspense>
    </>
  );
}
