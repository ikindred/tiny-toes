import { Suspense } from "react";
import Link from "next/link";
import { TZ, TZ_OFFSET } from "@/lib/baby";
import { CardSkeleton } from "@/components/Skeletons";
import { chipCls } from "@/components/ui";
import {
  RANGE_KEYS, RANGE_LABEL, TAB_KEYS, TAB_LABEL, buildRange, parseRange, parseTab, showsAverages, type RangeKey, type TabKey,
} from "@/lib/analytics";
import { FeedingTab, OverviewTab, SleepTab } from "./tabs";

const href = (tab: TabKey, range: RangeKey) => `/analytics?tab=${tab}&range=${range}`;
const TABS = { overview: OverviewTab, feeding: FeedingTab, sleep: SleepTab } as const;

export default async function Analytics({ searchParams }: { searchParams: Promise<{ tab?: string; range?: string }> }) {
  const params = await searchParams;
  const tab = parseTab(params.tab);
  const rangeKey = parseRange(params.range);
  const range = buildRange(rangeKey, new Date(), { timeZone: TZ, utcOffset: TZ_OFFSET });
  const Tab = TABS[tab];

  return (
    <>
      <nav aria-label="Analytics sections" className="flex flex-wrap gap-2 md:col-span-2">
        {TAB_KEYS.map((t) => (
          <Link key={t} href={href(t, rangeKey)} aria-current={t === tab ? "page" : undefined} className={chipCls(t === tab)}>
            {TAB_LABEL[t]}
          </Link>
        ))}
      </nav>
      <nav aria-label="Time range" className="flex flex-wrap gap-2 md:col-span-2">
        {RANGE_KEYS.map((r) => (
          <Link key={r} href={href(tab, r)} aria-current={r === rangeKey ? "true" : undefined} className={chipCls(r === rangeKey)}>
            {RANGE_LABEL[r]}
          </Link>
        ))}
      </nav>
      {showsAverages(range) && (
        <p className="text-xs font-semibold text-muted md:col-span-2">
          Per-day averages count the days that have passed: finished days plus today so far (at least one hour).
        </p>
      )}
      {/* Only the active tab fetches; the key shows the skeleton again when the tab or range changes. */}
      <Suspense key={`${tab}-${rangeKey}`} fallback={<><CardSkeleton icon="chart" rows={2} /><CardSkeleton icon="chart" rows={2} /></>}>
        <Tab range={range} />
      </Suspense>
    </>
  );
}
