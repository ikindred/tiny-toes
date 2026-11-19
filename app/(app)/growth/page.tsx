import GuardedForm from "@/components/GuardedForm";
import SubmitButton from "@/components/SubmitButton";
import Link from "next/link";
import { requireBaby, signUrls, todayStr } from "@/lib/baby";
import { Card, Details, Field, Thumbs, ghostBtn, inputCls, fmtDate } from "@/components/ui";
import LineChart from "@/components/LineChart";
import PhotoPicker from "@/components/PhotoPicker";
import ConfirmActionButton from "@/components/ConfirmActionButton";
import { addMeasurement, deleteRow } from "../actions";

export default async function Growth() {
  const { supabase, baby } = await requireBaby();
  const { data } = await supabase.from("measurements").select("*").eq("baby_id", baby.id).order("measured_on");
  const rows = data ?? [];
  const urls = await signUrls(supabase, rows.flatMap((r) => r.photo_paths));
  const series = (k: "weight_kg" | "height_cm" | "head_cm") =>
    rows.filter((r) => r[k] !== null).map((r) => ({
      x: new Date(r.measured_on).getTime(), y: Number(r[k]), label: fmtDate(r.measured_on),
    }));

  return (
    <>
      <Details summary="Add measurement">
        <GuardedForm action={addMeasurement} className="space-y-3">
          <Field label="Date"><input type="date" name="measured_on" defaultValue={todayStr()} className={inputCls} /></Field>
          <div className="grid grid-cols-3 gap-3">
            <Field label="Weight (kg)"><input name="weight_kg" type="number" step="0.01" min="0" className={inputCls} /></Field>
            <Field label="Height (cm)"><input name="height_cm" type="number" step="0.1" min="0" className={inputCls} /></Field>
            <Field label="Head (cm)"><input name="head_cm" type="number" step="0.1" min="0" className={inputCls} /></Field>
          </div>
          <Field label="Note"><input name="note" className={inputCls} placeholder="Pediatrician visit, home scale…" /></Field>
          <PhotoPicker babyId={baby.id} name="photos" label="Add a photo" />
          <SubmitButton>Save</SubmitButton>
        </GuardedForm>
      </Details>

      <Card title="Growth curves" icon="ruler" tone="butter">
        {rows.length === 0 ? <p className="text-sm font-semibold text-muted">Add a measurement to see charts.</p> : (
          <div className="space-y-4">
            <LineChart title="Weight" unit="kg" points={series("weight_kg")} color="#c9356b" />
            <LineChart title="Height" unit="cm" points={series("height_cm")} color="#2a7560" />
            <LineChart title="Head circumference" unit="cm" points={series("head_cm")} color="#5b3fa6" />
          </div>
        )}
      </Card>

      <Card title="History" icon="diary" tone="sky">
        <ul className="divide-y divide-edge text-[13px] font-bold">
          {[...rows].reverse().map((r) => (
            <li key={r.id} className="flex min-h-11 flex-wrap items-center justify-between gap-2 py-1.5">
              <span>{fmtDate(r.measured_on)} · {r.weight_kg ?? "–"} kg · {r.height_cm ?? "–"} cm · {r.head_cm ?? "–"} cm{r.note && <span className="font-semibold text-muted"> · {r.note}</span>}</span>
              <span className="flex flex-wrap items-center gap-2">
                <Thumbs urls={r.photo_paths.map((p: string) => urls[p]).filter(Boolean)} />
                <Link href={`/growth/${r.id}/edit`} className={ghostBtn}>Edit</Link>
                <ConfirmActionButton action={deleteRow} data={{ table: "measurements", id: r.id }} className={ghostBtn} ariaLabel="Remove measurement"
                  title="Remove this measurement?" confirmLabel="Remove"
                  message="It will disappear from the growth charts and its photos will be removed. This can't be undone.">Remove</ConfirmActionButton>
              </span>
            </li>
          ))}
          {!rows.length && <li className="py-2 font-semibold text-muted">No measurements yet.</li>}
        </ul>
      </Card>
    </>
  );
}
