import type { createClient } from "@/lib/supabase/server";
import { TZ, fmtLogTime, signUrls, type Baby } from "@/lib/baby";
import { Card } from "@/components/ui";
import MilkSheet from "@/components/MilkSheet";
import MilkWatchItem from "@/components/MilkWatchItem";
import { clockLabel, describeMilk, type MilkLog } from "@/lib/milk";
import { milkInitial } from "./milkInitial";

const GUIDANCE_NOTE = "Based on CDC guidance for healthy full-term babies. Check with your pediatrician.";

/** Open milk notes (not yet finished or discarded), newest first, each with a live discard countdown. */
export default async function MilkWatchCard({ supabase, baby }: {
  supabase: Awaited<ReturnType<typeof createClient>>; baby: Baby;
}) {
  const { data } = await supabase.from("quick_logs").select("*")
    .eq("baby_id", baby.id).eq("kind", "milk").is("milk_closed_at", null)
    .order("logged_at", { ascending: false });
  const logs = (data ?? []) as MilkLog[];
  const urls = await signUrls(supabase, logs.flatMap((l) => l.photo_paths));

  return (
    <Card title="Milk watch" icon="milk" tone="lav">
      {logs.length === 0 ? (
        <p className="text-sm font-semibold text-muted">No open milk. Add a note with the Milk button above.</p>
      ) : (
        <ul className="space-y-2">
          {logs.map((l) => (
            <li key={l.id}>
              <MilkWatchItem
                id={l.id}
                discardBy={l.discard_by}
                discardLabel={fmtLogTime(l.discard_by)}
                summary={describeMilk({ type: l.milk_type, state: l.milk_state, location: l.milk_location })}
                clockText={`${clockLabel(l.milk_type, l.milk_state)} ${fmtLogTime(l.logged_at)}`}
                note={l.note}
                photoUrls={l.photo_paths.map((p) => urls[p]).filter(Boolean)}
                editSheet={<MilkSheet babyId={baby.id} tz={TZ} initial={milkInitial(l, urls)} variant="ghost" />}
              />
            </li>
          ))}
        </ul>
      )}
      <p className="text-xs font-semibold text-muted">{GUIDANCE_NOTE}</p>
    </Card>
  );
}
