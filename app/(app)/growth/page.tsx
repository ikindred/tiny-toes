import { requireBaby, signUrls, todayStr } from "@/lib/baby";
import EmptyNote from "@/components/EmptyNote";
import GrowthView, { type GrowthRowData } from "@/components/GrowthView";
import { AddMeasurementButton } from "@/components/MeasurementSheet";

export default async function Growth() {
  const { supabase, baby } = await requireBaby();
  const { data, error } = await supabase.from("measurements")
    .select("id,measured_on,weight_kg,height_cm,head_cm,note,photo_paths").eq("baby_id", baby.id).order("measured_on");
  const records = data ?? [];
  const urls = await signUrls(supabase, records.flatMap((r) => r.photo_paths ?? []));
  const rows: GrowthRowData[] = records.map((r) => ({
    id: r.id, measured_on: r.measured_on, weight_kg: r.weight_kg, height_cm: r.height_cm, head_cm: r.head_cm, note: r.note,
    photos: (r.photo_paths as string[] ?? []).filter((p) => urls[p]).map((p) => ({ path: p, url: urls[p] })),
  }));
  const today = todayStr();

  return (
    <>
      <div className="flex items-center justify-between gap-3 px-1.5 md:col-span-2">
        <h2 className="font-display text-xl font-semibold">Growth</h2>
        <AddMeasurementButton babyId={baby.id} today={today} />
      </div>
      {error && <EmptyNote>Couldn&apos;t load measurements. Please reload the page.</EmptyNote>}
      {!error && rows.length === 0 && <EmptyNote>No measurements yet. Add the first one to see growth charts.</EmptyNote>}
      {rows.length > 0 && <GrowthView rows={rows} babyId={baby.id} today={today} />}
    </>
  );
}
