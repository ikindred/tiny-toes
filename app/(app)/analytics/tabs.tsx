import { TZ, TZ_OFFSET, requireBaby } from "@/lib/baby";
import { Card } from "@/components/ui";
import BarChart from "@/components/BarChart";
import {
  feedingStats, formatAverage, formatMinutes, formatPercent, milkStats, overviewStats, sleepTab,
  type MilkBatchEvents, type Range,
} from "@/lib/analytics";
import { fetchAllPages } from "@/lib/paginate";
import { effectiveEvents, type Correction, type StoredEvent } from "@/lib/milk-edit";
import EmptyNote from "@/components/EmptyNote";
import { NO_DATA_MESSAGE, feedingVisibility, overviewVisibility, sleepVisibility } from "@/lib/analytics-view";
import { FetchProblem, MetricCard, Stat, StatGrid, TruncatedNote, shortDay } from "./parts";

const ZONE = { timeZone: TZ, utcOffset: TZ_OFFSET };
const iso = (d: Date) => d.toISOString();
const sleepOverlapFilter = (range: Range) => `ended_at.is.null,ended_at.gt.${iso(range.start)}`;

const count = (n: number) => String(n);
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

export async function OverviewTab({ range }: { range: Range }) {
  const { supabase, baby } = await requireBaby();
  const now = new Date();
  // Both queries run together and read every page (newest first); each is bounded by the range and selects only what is counted.
  const [logs, sleep] = await Promise.all([
    fetchAllPages((from, to) => supabase.from("quick_logs").select("kind,logged_at,diaper_changed").eq("baby_id", baby.id)
      .in("kind", ["pee", "poop", "feed", "diaper_change"]).gte("logged_at", iso(range.start)).lt("logged_at", iso(range.end))
      .order("logged_at", { ascending: false }).order("id", { ascending: false }).range(from, to)),
    fetchAllPages((from, to) => supabase.from("sleep_sessions").select("started_at,ended_at").eq("baby_id", baby.id)
      .lt("started_at", iso(range.end)).or(sleepOverlapFilter(range))
      .order("started_at", { ascending: false }).order("id", { ascending: false }).range(from, to)),
  ]);
  if (logs.error || sleep.error) return <FetchProblem />;
  const o = overviewStats(logs.rows, sleep.rows, range, now, ZONE);
  const series = (s: typeof o.pee) => ({ total: count(s.total), perDay: s.perDay === undefined ? undefined : formatAverage(s.perDay), days: s.days, format: count });
  const show = overviewVisibility(o);
  // A card appears only when its metric has data; with nothing at all there is one note, not five zero cards.
  if (show.isEmpty) return <><TruncatedNote counts={[logs.isTruncated ? logs.rows.length : 0]} /><EmptyNote>{NO_DATA_MESSAGE}</EmptyNote></>;
  return (
    <>
      <TruncatedNote counts={[logs.isTruncated ? logs.rows.length : 0, sleep.isTruncated ? sleep.rows.length : 0]} />
      {show.pee && <MetricCard title="Pee" icon="drop" tone="sky" color="#2f7fb8" {...series(o.pee)} />}
      {show.poop && <MetricCard title="Poop" icon="poop" tone="butter" color="#a8741a" {...series(o.poop)} />}
      {show.feeds && <MetricCard title="Feeds" icon="bottle" tone="blush" color="#c9356b" {...series(o.feeds)} />}
      {show.diaperChanges && <MetricCard title="Diaper changes" icon="diaper" tone="mint" color="#2a7560" {...series(o.diaperChanges)} />}
      {show.sleep && (
        <MetricCard title="Sleep" icon="moon" tone="lav" color="#5b3fa6"
          total={formatMinutes(o.sleep.totalMinutes)} perDay={o.sleep.perDayMinutes === undefined ? undefined : formatMinutes(o.sleep.perDayMinutes)}
          days={o.sleep.days} format={formatMinutes} />
      )}
    </>
  );
}

export async function FeedingTab({ range }: { range: Range }) {
  const { supabase, baby } = await requireBaby();
  // Feeds, plus every milk step in the range with its batch's whole history, so milk pumped before the range and used
  // inside it is still understood. The events are the source; the cached batch columns are never read.
  const [feeds, events] = await Promise.all([
    fetchAllPages((from, to) => supabase.from("quick_logs").select("kind,logged_at,milk_batch_id").eq("baby_id", baby.id).eq("kind", "feed")
      .gte("logged_at", iso(range.start)).lt("logged_at", iso(range.end))
      .order("logged_at", { ascending: false }).order("id", { ascending: false }).range(from, to)),
    fetchAllPages((from, to) => supabase.from("milk_events").select("milk_id,batch:quick_logs!milk_id(milk_events!milk_id(id,kind,at,voided_at,seq), milk_corrections!milk_id(target_event_id,changes,seq))")
      .eq("baby_id", baby.id).is("voided_at", null).gte("at", iso(range.start)).lt("at", iso(range.end))
      .order("at", { ascending: false }).order("seq", { ascending: false }).range(from, to)),
  ]);
  if (feeds.error || events.error) return <FetchProblem />;

  const batches = new Map<string, MilkBatchEvents>();
  for (const row of events.rows) {
    const batch = row.batch as unknown as { milk_events: StoredEvent[]; milk_corrections: Correction[] } | null;
    if (!batch || batches.has(row.milk_id)) continue;
    // Corrected times, so a pumped time or step that was edited counts on the day it really happened.
    batches.set(row.milk_id, { id: row.milk_id, events: effectiveEvents(batch.milk_events, batch.milk_corrections ?? []) });
  }

  const f = feedingStats(feeds.rows, range, ZONE);
  const m = milkStats([...batches.values()], range, ZONE);
  const show = feedingVisibility(f, m);
  const note = <TruncatedNote counts={[feeds.isTruncated ? feeds.rows.length : 0, events.isTruncated ? events.rows.length : 0]} />;
  if (show.isEmpty) return <>{note}<EmptyNote>{NO_DATA_MESSAGE}</EmptyNote></>;
  return (
    <>
      {note}
      {show.feeds && (
        <MetricCard title="Feeds" icon="bottle" tone="blush" color="#c9356b" total={count(f.feeds.total)}
          perDay={f.feeds.perDay === undefined ? undefined : formatAverage(f.feeds.perDay)} days={f.feeds.days} format={count} />
      )}
      {show.gap && (
        <Card title="Time between feeds" icon="clock" tone="sky">
          <Stat label="Average gap" value={formatMinutes(f.averageGapMinutes)} />
        </Card>
      )}
      {show.linked && (
        <Card title="Milk used on feeds" icon="milk" tone="mint">
          <StatGrid>
            <Stat label="With milk" value={count(f.linked)} hint={formatPercent(f.linkedShare)} />
            <Stat label="Without milk" value={count(f.unlinked)} hint="Skipped or not recorded" />
          </StatGrid>
        </Card>
      )}
      {show.pumped && (
        <MetricCard title="Milk batches pumped" icon="milk" tone="lav" color="#5b3fa6" total={count(m.pumped.total)}
          perDay={m.pumped.perDay === undefined ? undefined : formatAverage(m.pumped.perDay)} days={m.pumped.days} format={count} />
      )}
      {show.milkOutcomes && (
        <Card title="What happened to the milk" icon="bottle" tone="butter">
          <StatGrid>
            <Stat label="Finished" value={count(m.finished)} />
            <Stat label="Leftover" value={count(m.leftover)} />
            <Stat label="Discarded" value={count(m.discarded)} hint="Expired or thrown away" />
            <Stat label="Wasted" value={count(m.wasted)} hint="Discarded without being fed" />
          </StatGrid>
          {m.firstUseCount > 0 && (
            <Stat label="Average time from pump to first use" value={formatMinutes(m.averagePumpToUseMinutes)} hint={plural(m.firstUseCount, "batch")} />
          )}
          <p className="text-xs font-semibold text-muted">Counted by batch, on the day each step happened. A batch can be both leftover and finished.</p>
        </Card>
      )}
    </>
  );
}

export async function SleepTab({ range }: { range: Range }) {
  const { supabase, baby } = await requireBaby();
  const now = new Date();
  const sessions = await fetchAllPages((from, to) => supabase.from("sleep_sessions").select("started_at,ended_at").eq("baby_id", baby.id)
    .lt("started_at", iso(range.end)).or(sleepOverlapFilter(range))
    .order("started_at", { ascending: false }).order("id", { ascending: false }).range(from, to));
  if (sessions.error) return <FetchProblem />;
  const s = sleepTab(sessions.rows, range, now, ZONE);
  if (sleepVisibility(s).isEmpty) return <><TruncatedNote counts={[sessions.isTruncated ? sessions.rows.length : 0]} /><EmptyNote>{NO_DATA_MESSAGE}</EmptyNote></>;
  return (
    <>
      <TruncatedNote counts={[sessions.isTruncated ? sessions.rows.length : 0]} />
      <Card title="Sleep per day" icon="moon" tone="lav">
        <BarChart title="Sleep" days={s.days} color="#5b3fa6" format={formatMinutes} shortDay={shortDay} />
        <StatGrid>
          <Stat label="Total" value={formatMinutes(s.stats.totalMinutes)} />
          {s.stats.averageMinutesPerDay !== undefined && <Stat label="Average per day" value={formatMinutes(s.stats.averageMinutesPerDay)} />}
        </StatGrid>
      </Card>
      <Card title="Stretches" icon="clock" tone="sky">
        <StatGrid>
          <Stat label="Longest stretch" value={formatMinutes(s.stats.longestMinutes > 0 ? s.stats.longestMinutes : null)} />
          <Stat label="Naps" value={count(s.stats.napCount)} />
          <Stat label="Nights" value={count(s.stats.nightCount)} />
        </StatGrid>
        <p className="text-xs font-semibold text-muted">Night is a sleep that starts between 7 PM and 5 AM. Sleep still going counts up to now.</p>
      </Card>
    </>
  );
}
