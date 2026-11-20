"use client";
import { useState } from "react";
import { Card, chipCls, fmtDate } from "./ui";
import { Icon } from "./icons";
import LineChart from "./LineChart";
import { MeasurementRowButton, type MeasurementValues } from "./MeasurementSheet";
import type { ExistingPhoto } from "./ExistingPhotos";
import {
  MEASURES, MEASURE_ORDER, RANGES, RANGE_LABEL, formatChange, inRange, seriesOf, summarize, type GrowthRange, type MeasureKey, type MeasurementRow,
} from "@/lib/growth";

const COLORS: Record<MeasureKey, string> = { weight: "#c9356b", length: "#2a7560", head: "#5b3fa6" };

export interface GrowthRowData extends MeasurementRow { photos: ExistingPhoto[] }

const text = (value: number | null) => (value === null || value === undefined ? "" : String(Number(value)));

/**
 * The Growth page body when there is data: the latest value of each measure with its change, one chart card with tabs
 * and a range control, and the history (each row opens its details sheet). Measures with no data are left out.
 */
export default function GrowthView({ rows, babyId, today }: { rows: GrowthRowData[]; babyId: string; today: string }) {
  const summary = summarize(rows);
  const available = MEASURE_ORDER.filter((key) => seriesOf(rows, key).length > 0);
  const [measure, setMeasure] = useState<MeasureKey>(available[0]);
  const [range, setRange] = useState<GrowthRange>("all");

  const active = available.includes(measure) ? measure : available[0];
  const meta = MEASURES[active];
  const points = inRange(seriesOf(rows, active), range, today)
    .map((p) => ({ x: new Date(`${p.date}T00:00:00Z`).getTime(), y: p.value, label: fmtDate(p.date) }));
  const history = [...rows].sort((a, b) => b.measured_on.localeCompare(a.measured_on));

  return (
    <>
      {/* Latest value of each measure, and what changed since the one before. */}
      <ul aria-label="Latest measurements" className="grid grid-cols-[repeat(auto-fit,minmax(6rem,1fr))] gap-3 md:col-span-2">
        {summary.map((s) => (
          <li key={s.key} className="min-w-0 space-y-0.5 rounded-[22px] border-2 border-edge bg-white p-3 shadow-[0_4px_0_var(--color-lift)]">
            <p className="text-xs font-bold text-muted">{MEASURES[s.key].label}</p>
            <p className="break-words font-display text-xl font-semibold leading-tight">{s.value} <span className="text-sm">{MEASURES[s.key].unit}</span></p>
            <p className="text-xs font-semibold text-muted">{fmtDate(s.date)}</p>
            {s.change !== null && s.previousDate && (
              <p className="text-xs font-extrabold text-teal">{formatChange(s.change, MEASURES[s.key].unit)} <span className="font-semibold text-muted">since {fmtDate(s.previousDate)}</span></p>
            )}
          </li>
        ))}
      </ul>

      <div className="md:col-span-2">
        <Card title="Growth chart" icon="ruler" tone="butter">
          <div className="space-y-3">
            <div role="tablist" aria-label="Measure" className="flex flex-wrap gap-2">
              {available.map((key) => (
                <button key={key} type="button" role="tab" aria-selected={active === key} onClick={() => setMeasure(key)} className={chipCls(active === key)}>
                  {MEASURES[key].label}
                </button>
              ))}
            </div>
            <div role="group" aria-label="Time range" className="flex flex-wrap gap-2">
              {RANGES.map((r) => (
                <button key={r} type="button" aria-pressed={range === r} onClick={() => setRange(r)}
                  className={`inline-flex min-h-11 items-center rounded-full border-2 px-4 text-[13px] font-bold ${range === r ? "border-berry bg-blush text-berry-ink" : "border-edge bg-white text-muted"}`}>
                  {RANGE_LABEL[r]}
                </button>
              ))}
            </div>
            {points.length > 0
              ? <LineChart title={meta.label} unit={meta.unit} points={points} color={COLORS[active]} />
              : <p className="text-sm font-semibold text-muted">No {meta.label.toLowerCase()} measurements in this range. Try a longer one.</p>}
          </div>
        </Card>
      </div>

      <div className="md:col-span-2">
        <Card title="History" icon="diary" tone="sky">
          <ul className="space-y-2">
            {history.map((r) => {
              const values: MeasurementValues = {
                id: r.id, measured_on: r.measured_on, weight_kg: text(r.weight_kg), height_cm: text(r.height_cm), head_cm: text(r.head_cm), note: r.note ?? "",
              };
              const parts = MEASURE_ORDER.flatMap((key) => {
                const value = r[MEASURES[key].field];
                return value === null || value === undefined ? [] : [`${MEASURES[key].label} ${Number(value)} ${MEASURES[key].unit}`];
              });
              return (
                <li key={r.id}>
                  <MeasurementRowButton values={values} photos={r.photos} babyId={babyId} today={today}
                    ariaLabel={`Open details for the ${fmtDate(r.measured_on)} measurement`}
                    className="flex w-full items-center gap-2.5 rounded-[20px] bg-[#fff9f5] p-3">
                    <span className="block min-w-0 flex-1">
                      <span className="block text-sm font-extrabold">{fmtDate(r.measured_on)}</span>
                      <span className="block break-words text-[13px] font-semibold text-muted">{parts.join(" · ")}</span>
                      {r.note && <span className="block break-words text-[13px] font-semibold text-muted">{r.note}</span>}
                    </span>
                    <Icon name="chevron" size={20} className="flex-none text-muted" />
                  </MeasurementRowButton>
                </li>
              );
            })}
          </ul>
        </Card>
      </div>
    </>
  );
}
