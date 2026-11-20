import Link from "next/link";
import EmptyNote from "@/components/EmptyNote";
import type { createClient } from "@/lib/supabase/server";
import { TZ, TZ_OFFSET, fmtLogTime, signUrls, type Baby } from "@/lib/baby";
import { Card } from "@/components/ui";
import MilkWatchItem from "@/components/MilkWatchItem";
import MilkHelpSheet from "@/components/MilkHelpSheet";
import { Icon } from "@/components/icons";
import { MILK_GUIDANCE_NOTE, clockLabel, type MilkLog } from "@/lib/milk";
import { recentlyClosedCutoff } from "@/lib/milk-lifecycle";
import { milkWatchView } from "@/lib/milk-rows";
import { MILK_TRACE_SELECT, effectiveEvents, type Correction } from "@/lib/milk-edit";
import { fetchMemberNames } from "@/lib/members-server";
import { quickHref } from "@/lib/quick-days";

type MilkLogWithEvents = MilkLog & { milk_events: { id?: string; kind: string; at: string; note: string | null; voided_at: string | null; seq?: number; recorded_by?: string | null }[] | null; milk_corrections?: Correction[] | null };

/** Every batch in every status, newest first, each opening its trace: the Quick notes list filtered to milk. */
const SeeAllMilk = () => (
  <Link href={quickHref({ kind: "milk", pages: 1 })}
    className="inline-flex min-h-11 items-center gap-1.5 text-[13px] font-bold text-berry-ink underline">
    <Icon name="diary" size={16} />See all milk
  </Link>
);

const shortDate = (iso: string) =>
  new Intl.DateTimeFormat("en-US", { timeZone: TZ, month: "short", day: "numeric" }).format(new Date(iso));

/**
 * Open milk, soonest discard first (frozen batches in a collapsed stash), plus a "Recently closed" section: batches
 * finished or discarded in the last 24 hours, each with Undo last step. After 24 hours they drop off.
 */
export default async function MilkWatchCard({ supabase, baby }: {
  supabase: Awaited<ReturnType<typeof createClient>>; baby: Baby;
}) {
  const now = new Date();
  // One query: open batches and those closed within 24 hours, each with its event trace embedded.
  const result = await supabase.from("quick_logs").select(`*, ${MILK_TRACE_SELECT}`)
    .eq("baby_id", baby.id).eq("kind", "milk")
    .or(`milk_closed_at.is.null,milk_closed_at.gt.${recentlyClosedCutoff(now).toISOString()}`)
    .order("discard_by", { ascending: true })
    .order("at", { referencedTable: "milk_events", ascending: true })
    .order("seq", { referencedTable: "milk_events", ascending: true });
  // A failed query is an error state, never "No open milk".
  const view = milkWatchView(result as { data: MilkLogWithEvents[] | null; error: { message: string } | null }, now);
  if (view.kind === "error") {
    return (
      <Card title="Milk watch" icon="milk" tone="lav" right={<MilkHelpSheet />}>
        <p role="alert" className="flex gap-2 text-sm font-bold text-berry-ink">
          <Icon name="alert" size={18} className="mt-0.5 flex-none" />{view.message}
        </p>
        <SeeAllMilk />
      </Card>
    );
  }
  const { live, open, stash, recentlyClosed } = view;
  // With nothing open and nothing recently closed there is no card: one friendly line instead.
  if (live.length === 0 && recentlyClosed.length === 0) return <EmptyNote>No open milk. Tap Milk above to add a batch.</EmptyNote>;
  const [urls, memberNames] = await Promise.all([
    signUrls(supabase, [...live, ...recentlyClosed].flatMap((l) => l.photo_paths)),
    fetchMemberNames(supabase, baby.id),
  ]);

  const renderItem = (l: MilkLogWithEvents) => (
    <li key={l.id}>
      <MilkWatchItem
        id={l.id}
        type={l.milk_type}
        events={effectiveEvents((l.milk_events ?? []).map((e) => ({ ...e, id: e.id ?? "" })), l.milk_corrections ?? []).map((e) => ({
          kind: e.kind, at: e.at, fromFeed: e.note === "feed", editedFrom: e.editedFrom,
          by: e.recorded_by && memberNames ? memberNames[e.recorded_by] ?? null : null,
        }))}
        discardBy={l.discard_by}
        useByLabel={shortDate(l.discard_by)}
        timeZone={TZ}
        utcOffset={TZ_OFFSET}
        clockText={`${clockLabel(l.milk_type, "fresh", "room")} ${fmtLogTime(l.logged_at)}`}
        note={l.note}
        photoUrls={l.photo_paths.map((p) => urls[p]).filter(Boolean)}
      />
    </li>
  );

  return (
    <Card title="Milk watch" icon="milk" tone="lav" right={<MilkHelpSheet />}>
      {live.length === 0 ? (
        <p className="text-sm font-semibold text-muted">No open milk. Add a note with the Milk button above.</p>
      ) : (
        <>
          {open.length > 0 && <ul className="space-y-2">{open.map(renderItem)}</ul>}
          {stash.length > 0 && (
            <details className="group rounded-[20px] border-2 border-edge bg-white">
              <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-3.5 text-sm font-extrabold">
                <Icon name="snow" size={18} />
                Freezer stash
                <span className="rounded-full bg-lav px-2.5 py-0.5 text-xs font-extrabold text-[#5b3fa6]">{stash.length}</span>
              </summary>
              <ul className="space-y-2 p-2">{stash.map(renderItem)}</ul>
            </details>
          )}
        </>
      )}
      {recentlyClosed.length > 0 && (
        <details className="rounded-[20px] border-2 border-edge bg-white">
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-3.5 text-sm font-extrabold">
            <Icon name="clock" size={18} />
            Recently closed
            <span className="rounded-full bg-lav px-2.5 py-0.5 text-xs font-extrabold text-[#5b3fa6]">{recentlyClosed.length}</span>
          </summary>
          <ul className="space-y-2 p-2">{recentlyClosed.map(renderItem)}</ul>
        </details>
      )}
      <SeeAllMilk />
      <p className="text-xs font-semibold text-muted">{MILK_GUIDANCE_NOTE}</p>
    </Card>
  );
}
