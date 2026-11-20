// Growth measurements: the three measures and their units, the latest-value summary with the change since the previous
// one, range filtering for the chart, and form validation with friendly messages. Pure (callers pass today's date).
import { addDays } from "./quick-days.ts";

export type MeasureKey = "weight" | "length" | "head";

export interface MeasureMeta {
  key: MeasureKey; label: string; unit: string;
  /** The measurements column and form field */
  field: "weight_kg" | "height_cm" | "head_cm";
  /** Plausible range for a baby, in the unit; outside it the form asks to check the number */
  min: number; max: number; decimals: number;
}

export const MEASURES: Record<MeasureKey, MeasureMeta> = {
  weight: { key: "weight", label: "Weight", unit: "kg", field: "weight_kg", min: 0.3, max: 30, decimals: 2 },
  length: { key: "length", label: "Length", unit: "cm", field: "height_cm", min: 20, max: 130, decimals: 1 },
  head: { key: "head", label: "Head", unit: "cm", field: "head_cm", min: 15, max: 60, decimals: 1 },
};
export const MEASURE_ORDER: readonly MeasureKey[] = ["weight", "length", "head"];

export interface MeasurementRow {
  id: string; measured_on: string; weight_kg: number | null; height_cm: number | null; head_cm: number | null; note: string | null;
}

const valueOf = (row: MeasurementRow, key: MeasureKey): number | null => {
  const raw = row[MEASURES[key].field];
  return raw === null || raw === undefined ? null : Number(raw);
};

export interface SeriesPoint { id: string; date: string; value: number }

/** One measure's values, oldest first (rows without that measure are skipped). */
export function seriesOf(rows: readonly MeasurementRow[], key: MeasureKey): SeriesPoint[] {
  return rows
    .flatMap((row) => { const value = valueOf(row, key); return value === null ? [] : [{ id: row.id, date: row.measured_on, value }]; })
    .sort((a, b) => a.date.localeCompare(b.date));
}

// ---- Summary ----

const round = (value: number, decimals: number) => Math.round(value * 10 ** decimals) / 10 ** decimals;

export interface MeasureSummary {
  key: MeasureKey; value: number; date: string;
  /** Change since the previous measurement of this measure; null when there is no earlier one */
  change: number | null; previousDate: string | null;
}

/** The latest value of each measure with its date and change since the one before. Measures with no data are left out. */
export function summarize(rows: readonly MeasurementRow[]): MeasureSummary[] {
  return MEASURE_ORDER.flatMap((key) => {
    const series = seriesOf(rows, key);
    const latest = series[series.length - 1];
    if (!latest) return [];
    const previous = series[series.length - 2];
    return [{
      key, value: latest.value, date: latest.date,
      change: previous ? round(latest.value - previous.value, MEASURES[key].decimals) : null,
      previousDate: previous?.date ?? null,
    }];
  });
}

/** "+0.4 kg", "-0.1 kg", or "No change". */
export function formatChange(change: number, unit: string): string {
  if (change === 0) return "No change";
  return `${change > 0 ? "+" : "-"}${Math.abs(change)} ${unit}`;
}

// ---- Range ----

export const RANGES = ["3m", "6m", "all"] as const;
export type GrowthRange = (typeof RANGES)[number];
export const RANGE_LABEL: Record<GrowthRange, string> = { "3m": "3 months", "6m": "6 months", all: "All" };
const RANGE_MONTHS: Record<Exclude<GrowthRange, "all">, number> = { "3m": 3, "6m": 6 };

/** YYYY-MM-DD shifted back by whole calendar months, clamping the day (May 31 minus 3 months is Feb 28). */
export function subtractMonths(ymd: string, months: number): string {
  const [year, month, day] = ymd.split("-").map(Number);
  const target = new Date(Date.UTC(year, month - 1 - months, 1));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  return `${target.getUTCFullYear()}-${String(target.getUTCMonth() + 1).padStart(2, "0")}-${String(Math.min(day, lastDay)).padStart(2, "0")}`;
}

/** Points inside the range (from the cutoff day through today, both included). "All" keeps everything. */
export function inRange<T extends { date: string }>(points: readonly T[], range: GrowthRange, today: string): T[] {
  if (range === "all") return [...points];
  const cutoff = subtractMonths(today, RANGE_MONTHS[range]);
  return points.filter((p) => p.date >= cutoff && p.date <= today);
}

// ---- Validation ----

export interface MeasurementFields {
  measured_on: string; weight_kg: number | null; height_cm: number | null; head_cm: number | null; note: string | null;
}

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
export const NEEDS_A_VALUE_MESSAGE = "Enter at least one measurement.";

function readMeasure(raw: string | null, meta: MeasureMeta): number | null {
  if (raw === null || raw.trim() === "") return null;
  const value = Number(raw.trim().replace(",", "."));
  if (!Number.isFinite(value)) throw new Error(`${meta.label} should be a number in ${meta.unit}.`);
  if (value < meta.min || value > meta.max) {
    throw new Error(`${meta.label} looks off. Enter it in ${meta.unit}, between ${meta.min} and ${meta.max}.`);
  }
  return round(value, meta.decimals);
}

/** Reads the add/edit form. At least one value is required; each must be plausible; the date can't be in the future. */
export function parseMeasurementForm(get: (name: string) => string | null, today: string): MeasurementFields {
  const date = get("measured_on")?.trim() || today;
  if (!DATE_ONLY.test(date)) throw new Error("Choose a valid date.");
  if (date > today) throw new Error("That date is in the future. Pick today or an earlier day.");
  const [weight_kg, height_cm, head_cm] = MEASURE_ORDER.map((key) => readMeasure(get(MEASURES[key].field), MEASURES[key]));
  if (weight_kg === null && height_cm === null && head_cm === null) throw new Error(NEEDS_A_VALUE_MESSAGE);
  return { measured_on: date, weight_kg, height_cm, head_cm, note: get("note")?.trim() || null };
}

// A re-export so callers needn't import quick-days just for date math on `today`.
export { addDays };
