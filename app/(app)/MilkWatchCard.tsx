import type { createClient } from "@/lib/supabase/server";
import { TZ, fmtLogTime, signUrls, type Baby } from "@/lib/baby";
import { Card } from "@/components/ui";
import MilkSheet from "@/components/MilkSheet";
import MilkWatchItem from "@/components/MilkWatchItem";
import MilkHelpSheet from "@/components/MilkHelpSheet";
import { Icon } from "@/components/icons";
import { MILK_GUIDANCE_NOTE, clockLabel, describeMilk, logSelection, warningLines, type MilkLog } from "@/lib/milk";
import { milkInitial } from "./milkInitial";

const shortDate = (iso: string) =>
  new Intl.DateTimeFormat("en-US", { timeZone: TZ, month: "short", day: "numeric" }).format(new Date(iso));

/** Open milk notes (not yet finished or discarded), soonest discard first; frozen ones sit in a collapsed stash. */
export default async function MilkWatchCard({ supabase, baby }: {
  supabase: Awaited<ReturnType<typeof createClient>>; baby: Baby;
}) {
  const { data } = await supabase.from("quick_logs").select("*")
    .eq("baby_id", baby.id).eq("kind", "milk").is("milk_closed_at", null)
    .order("discard_by", { ascending: true });
  const logs = (data ?? []) as MilkLog[];
  const urls = await signUrls(supabase, logs.flatMap((l) => l.photo_paths));

  // Freezer items stay out of the main list (and are easy to exclude from a future "milk expiring" job).
  const stash = logs.filter((l) => l.milk_location === "freezer");
  const open = logs.filter((l) => l.milk_location !== "freezer");

  const renderItem = (l: MilkLog) => {
    const selection = logSelection(l);
    return (
      <li key={l.id}>
        <MilkWatchItem
          id={l.id}
          discardBy={l.discard_by}
          discardLabel={fmtLogTime(l.discard_by)}
          useByLabel={shortDate(l.discard_by)}
          timeZone={TZ}
          isFrozen={l.milk_location === "freezer"}
          warnings={warningLines(selection)}
          summary={describeMilk(selection)}
          clockText={`${clockLabel(l.milk_type, l.milk_state, l.milk_location, l.milk_thaw_method)} ${fmtLogTime(l.logged_at)}`}
          note={l.note}
          photoUrls={l.photo_paths.map((p) => urls[p]).filter(Boolean)}
          editSheet={<MilkSheet babyId={baby.id} tz={TZ} initial={milkInitial(l, urls)} variant="ghost" />}
        />
      </li>
    );
  };

  return (
    <Card title="Milk watch" icon="milk" tone="lav" right={<MilkHelpSheet />}>
      {logs.length === 0 ? (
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
      <p className="text-xs font-semibold text-muted">{MILK_GUIDANCE_NOTE}</p>
    </Card>
  );
}
