"use client";
import { Fragment, useEffect, useState, type ReactNode } from "react";
import { Card, chipCls } from "./ui";
import ShowOlderLink from "./ShowOlderLink";
import EmptyNote from "./EmptyNote";
import { dateInZone } from "@/lib/age";
import { dayHeading, formatDayCounts, quickHref, type QuickFilter } from "@/lib/quick-days";
import { emptyMessage, filterSections, type FilterableLog } from "@/lib/quick-filter";
import { formatSleepDuration } from "@/lib/sleep";

const FILTERS: { kind: QuickFilter | null; label: string }[] = [
  { kind: null, label: "All" }, { kind: "pee", label: "Pee" }, { kind: "poop", label: "Poop" },
  { kind: "sleep", label: "Sleep" }, { kind: "feed", label: "Feed" }, { kind: "milk", label: "Milk" },
];

/** One row as the page hands it over: the fields to filter and group by, and the row already rendered on the server. */
export interface HistoryRow extends FilterableLog { node: ReactNode }

/**
 * The Quick notes history. The window is fetched once for every kind and filtered here, so a chip tap changes state and
 * the URL (history.replaceState) but never asks the server for anything: no skeleton, no refetch, no scroll jump.
 * The filter applies to every day section, so one bar sits above the list and stays under the top edge while scrolling.
 */
export default function QuickHistoryView({ rows, sleepMinutesByDay, today, timeZone, pages, daysShown, hasOlder, hasError, initialFilter }: {
  rows: HistoryRow[]; sleepMinutesByDay: Record<string, number>; today: string; timeZone: string; pages: number;
  daysShown: number; hasOlder: boolean; hasError: boolean; initialFilter: QuickFilter | null;
}) {
  const [filter, setFilter] = useState<QuickFilter | null>(initialFilter);
  const wantedUrl = quickHref({ kind: filter, pages });

  // The URL follows the filter (deep links, reload) without a router navigation. After a real navigation (Show older, a
  // saved edit) the URL is brought back in line with what is on screen.
  useEffect(() => {
    if (window.location.pathname + window.location.search !== wantedUrl) window.history.replaceState(null, "", wantedUrl);
  });

  const sections = filterSections(rows, filter, (loggedAt) => dateInZone(new Date(loggedAt), timeZone));
  const showsSleepTotals = filter === null || filter === "sleep";

  return (
    <div className="md:col-span-2">
      <div className="sticky top-0 z-[5] -mx-4 bg-ground px-4 pb-2 pt-2 md:-mx-6 md:px-6">
        <div className="relative">
          <nav aria-label="Filter by type" className="flex gap-2 overflow-x-auto pb-2 pr-10">
            {FILTERS.map((f) => (
              <button key={f.label} type="button" aria-pressed={filter === f.kind} onClick={() => setFilter(f.kind)}
                className={`${chipCls(filter === f.kind)} flex-none whitespace-nowrap transition-transform active:translate-y-px active:shadow-none`}>
                {f.label}
              </button>
            ))}
          </nav>
          <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-0 w-10 bg-gradient-to-l from-ground to-transparent" />
        </div>
      </div>
      <p className="px-1.5 pt-1 text-xs font-semibold text-muted">Showing the last {daysShown} days</p>

      <div className="mt-7 space-y-7">
        {sections.map((group) => {
          const sleepMinutes = showsSleepTotals ? sleepMinutesByDay[group.day] ?? 0 : 0;
          const counts = [
            formatDayCounts(group.counts, group.diaperChanges),
            sleepMinutes > 0 ? `Slept ${formatSleepDuration(sleepMinutes * 60_000)}` : "",
          ].filter(Boolean).join(" · ");
          return (
            <Card key={group.day} title={dayHeading(group.day, today)} icon="quick" tone="sky">
              {counts && <p className="text-[13px] font-bold text-muted">{counts}</p>}
              <ul className="space-y-2">
                {group.logs.map((l) => <Fragment key={l.id}>{(l as HistoryRow).node}</Fragment>)}
              </ul>
            </Card>
          );
        })}

        {hasError && (
          <p role="alert" className="py-6 text-center text-sm font-bold text-berry-ink">Couldn&apos;t load these notes. Please reload the page.</p>
        )}
        {!hasError && sections.length === 0 && (
          <EmptyNote>{emptyMessage(filter, pages)}</EmptyNote>
        )}
        {hasOlder && (
          <div className="flex justify-center">
            <ShowOlderLink href={quickHref({ kind: filter, pages: pages + 1 })} />
          </div>
        )}
      </div>
    </div>
  );
}
