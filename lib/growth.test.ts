import { test } from "node:test";
import assert from "node:assert/strict";
import { formatChange, inRange, parseMeasurementForm, seriesOf, subtractMonths, summarize, NEEDS_A_VALUE_MESSAGE, type MeasurementRow } from "./growth.ts";

const TODAY = "2026-11-20";
const row = (id: string, measured_on: string, w: number | null, l: number | null, h: number | null): MeasurementRow =>
  ({ id, measured_on, weight_kg: w, height_cm: l, head_cm: h, note: null });
const ROWS = [
  row("a", "2026-08-01", 3.2, 50, 35),
  row("b", "2026-10-02", 4.5, null, 37.4),
  row("c", "2026-11-18", 5.1, 58.5, null),
];

// ---- summary and change ----

test("the latest value of each measure, with its date and the change since that measure's previous value", () => {
  const [weight, length, head] = summarize(ROWS);
  assert.deepEqual(weight, { key: "weight", value: 5.1, date: "2026-11-18", change: 0.6, previousDate: "2026-10-02" });
  assert.deepEqual(length, { key: "length", value: 58.5, date: "2026-11-18", change: 8.5, previousDate: "2026-08-01" }, "skips the row with no length");
  assert.deepEqual(head, { key: "head", value: 37.4, date: "2026-10-02", change: 2.4, previousDate: "2026-08-01" }, "latest head is from an earlier visit");
});

test("rows may arrive in any order, and changes are rounded to the measure's precision", () => {
  const shuffled = [ROWS[2], ROWS[0], ROWS[1]];
  assert.deepEqual(summarize(shuffled), summarize(ROWS));
  const w = summarize([row("x", "2026-01-01", 3.1, null, null), row("y", "2026-02-01", 3.3, null, null)])[0];
  assert.equal(w.change, 0.2, "not 0.19999999999999973");
  assert.equal(formatChange(0.6, "kg"), "+0.6 kg");
  assert.equal(formatChange(-0.1, "kg"), "-0.1 kg");
  assert.equal(formatChange(0, "cm"), "No change");
});

test("a single measurement has no change; no measurements give an empty summary", () => {
  assert.deepEqual(summarize([row("a", "2026-11-01", 4, null, null)]), [{ key: "weight", value: 4, date: "2026-11-01", change: null, previousDate: null }]);
  assert.deepEqual(summarize([]), []);
  assert.deepEqual(seriesOf([], "weight"), []);
  assert.deepEqual(seriesOf([row("n", "2026-11-01", null, null, null)], "weight"), [], "a row with only a note adds nothing");
});

test("numeric values that arrive as strings are read as numbers", () => {
  const strings = [{ ...row("s", "2026-11-01", null, null, null), weight_kg: "4.50" as unknown as number }];
  assert.equal(summarize(strings)[0].value, 4.5);
});

// ---- range ----

test("3 months, 6 months and All keep the right points, with the cutoff day included", () => {
  const points = seriesOf(ROWS, "weight");
  assert.deepEqual(inRange(points, "all", TODAY).map((p) => p.id), ["a", "b", "c"]);
  assert.deepEqual(inRange(points, "3m", TODAY).map((p) => p.id), ["b", "c"], "Aug 1 is more than 3 months before Nov 20");
  assert.deepEqual(inRange(points, "6m", TODAY).map((p) => p.id), ["a", "b", "c"]);
  assert.deepEqual(inRange([{ date: "2026-08-20" }, { date: "2026-08-19" }], "3m", TODAY), [{ date: "2026-08-20" }], "exactly 3 months back is in, a day earlier is out");
  assert.deepEqual(inRange([], "3m", TODAY), []);
  assert.deepEqual(inRange(points, "3m", "2026-05-01"), [], "nothing recent in range gives an empty list, not an error");
});

test("subtracting months clamps to the end of a shorter month", () => {
  assert.equal(subtractMonths("2026-05-31", 3), "2026-02-28");
  assert.equal(subtractMonths("2028-05-31", 3), "2028-02-29");
  assert.equal(subtractMonths("2026-01-15", 3), "2025-10-15");
});

// ---- validation ----

const form = (fields: Record<string, string>) => (name: string) => fields[name] ?? null;

test("at least one value is required, and any one is enough", () => {
  assert.throws(() => parseMeasurementForm(form({}), TODAY), new RegExp(NEEDS_A_VALUE_MESSAGE));
  assert.throws(() => parseMeasurementForm(form({ weight_kg: "  ", note: "hi" }), TODAY), /at least one/);
  assert.deepEqual(parseMeasurementForm(form({ head_cm: "36.2" }), TODAY),
    { measured_on: TODAY, weight_kg: null, height_cm: null, head_cm: 36.2, note: null });
  const all = parseMeasurementForm(form({ measured_on: "2026-11-10", weight_kg: "4,25", height_cm: "55", head_cm: "37", note: " ok " }), TODAY);
  assert.deepEqual(all, { measured_on: "2026-11-10", weight_kg: 4.25, height_cm: 55, head_cm: 37, note: "ok" }, "a comma decimal works");
});

test("implausible numbers get a friendly message naming the unit and the range", () => {
  assert.throws(() => parseMeasurementForm(form({ weight_kg: "45" }), TODAY), /Weight looks off\. Enter it in kg, between 0\.3 and 30\./);
  assert.throws(() => parseMeasurementForm(form({ weight_kg: "0" }), TODAY), /Weight looks off/);
  assert.throws(() => parseMeasurementForm(form({ height_cm: "5" }), TODAY), /Length looks off\. Enter it in cm/);
  assert.throws(() => parseMeasurementForm(form({ head_cm: "300" }), TODAY), /Head looks off/);
  assert.throws(() => parseMeasurementForm(form({ weight_kg: "abc" }), TODAY), /Weight should be a number in kg/);
  assert.throws(() => parseMeasurementForm(form({ weight_kg: "-3" }), TODAY), /looks off/);
  assert.doesNotThrow(() => parseMeasurementForm(form({ weight_kg: "0.3", height_cm: "130", head_cm: "15" }), TODAY), "the limits themselves are fine");
});

test("the date defaults to today, must be valid, and can't be in the future", () => {
  assert.equal(parseMeasurementForm(form({ weight_kg: "4" }), TODAY).measured_on, TODAY);
  assert.throws(() => parseMeasurementForm(form({ weight_kg: "4", measured_on: "2026-11-21" }), TODAY), /in the future/);
  assert.throws(() => parseMeasurementForm(form({ weight_kg: "4", measured_on: "yesterday" }), TODAY), /valid date/);
  assert.doesNotThrow(() => parseMeasurementForm(form({ weight_kg: "4", measured_on: TODAY }), TODAY));
});
