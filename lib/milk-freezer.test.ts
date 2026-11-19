import { test } from "node:test";
import assert from "node:assert/strict";
import {
  EXPIRY_TABLE, MILK_WARNINGS, addCalendarMonths, clockLabel, computeDiscardBy, describeMilk, isSaveBlocked,
  milkWarnings, parseMilkSelection, type MilkSelection,
} from "./milk.ts";

const MIN = 60_000;
const HOUR = 60 * MIN;
const START = new Date("2026-11-19T06:00:00.000Z"); // 2:00 PM Asia/Manila

const breast = (state: MilkSelection["state"], location: MilkSelection["location"] = null,
  thawMethod: MilkSelection["thawMethod"] = null): MilkSelection => ({ type: "breast", state, location, thawMethod });
const formula = (state: MilkSelection["state"], location: MilkSelection["location"] = null): MilkSelection =>
  ({ type: "formula", state, location });

const discard = (selection: MilkSelection, clockStart = START) => computeDiscardBy({ ...selection, clockStart }).toISOString();

test("breast fresh freezer 2:00 PM is use-by 6 calendar months later, same time of day", () => {
  assert.equal(discard(breast("fresh", "freezer")), "2027-05-19T06:00:00.000Z");
});

test("breast thawed: fridge +24 h from completely thawed, counter +2 h", () => {
  assert.equal(discard(breast("thawed", null, "fridge")), "2026-11-20T06:00:00.000Z");
  assert.equal(discard(breast("thawed", null, "room")), "2026-11-19T08:00:00.000Z");
});

test("warmed breast 2:00 PM is discarded by 4:00 PM; formula fresh room +2 h, fridge +24 h", () => {
  assert.equal(discard(breast("warmed")), "2026-11-19T08:00:00.000Z");
  assert.equal(discard(formula("fresh", "room")), "2026-11-19T08:00:00.000Z");
  assert.equal(discard(formula("fresh", "fridge")), "2026-11-20T06:00:00.000Z");
});

test("thawed windows are exact to the minute", () => {
  const fridge = new Date(discard(breast("thawed", null, "fridge"))).getTime();
  assert.equal(fridge - START.getTime(), 24 * HOUR);
  assert.equal(fridge - 1 * MIN - START.getTime(), 24 * HOUR - MIN);
  assert.equal(new Date(discard(breast("thawed", null, "room"))).getTime() - START.getTime(), 2 * HOUR);
});

test("freezer months clamp to month end: Aug 31 -> Feb 28, and Feb 29 in a leap year", () => {
  assert.equal(discard(breast("fresh", "freezer"), new Date("2026-08-31T06:00:00.000Z")), "2027-02-28T06:00:00.000Z");
  assert.equal(discard(breast("fresh", "freezer"), new Date("2027-08-31T06:00:00.000Z")), "2028-02-29T06:00:00.000Z");
});

test("freezer months use the Manila calendar day, not the UTC day", () => {
  // 00:30 on Aug 31 in Manila is still Aug 30 in UTC.
  const frozen = new Date("2026-08-30T16:30:00.000Z");
  assert.equal(discard(breast("fresh", "freezer"), frozen), "2027-02-27T16:30:00.000Z");
});

test("addCalendarMonths crosses a year boundary and does not mutate its input", () => {
  const start = new Date("2026-11-19T06:00:00.000Z");
  assert.equal(addCalendarMonths(start, 6, "+08:00").toISOString(), "2027-05-19T06:00:00.000Z");
  assert.equal(addCalendarMonths(start, 12, "+08:00").toISOString(), "2027-11-19T06:00:00.000Z");
  assert.equal(start.getTime(), new Date("2026-11-19T06:00:00.000Z").getTime());
  assert.throws(() => addCalendarMonths(start, 6, "8"), /Invalid UTC offset/);
});

test("formula + freezer and formula + thawed are rejected everywhere", () => {
  assert.throws(() => computeDiscardBy({ ...formula("fresh", "freezer"), clockStart: START }), /should not be frozen/);
  assert.throws(() => computeDiscardBy({ ...formula("thawed"), thawMethod: "fridge", clockStart: START }), /should not be frozen/);
  assert.throws(() => parseMilkSelection({ type: "formula", state: "fresh", location: "freezer" }), /should not be frozen/);
  assert.throws(() => parseMilkSelection({ type: "formula", state: "thawed", location: null, thawMethod: "fridge" }), /should not be frozen/);
});

test("thawed milk needs a thaw method; fresh milk still needs a place", () => {
  assert.throws(() => computeDiscardBy({ ...breast("thawed"), clockStart: START }), /how the milk was thawed/);
  assert.throws(() => parseMilkSelection({ type: "breast", state: "thawed", location: null }), /how the milk was thawed/);
  assert.throws(() => parseMilkSelection({ type: "breast", state: "thawed", location: null, thawMethod: "freezer" }), /how the milk was thawed/);
  assert.throws(() => parseMilkSelection({ type: "breast", state: "fresh", location: null }), /storage place/);
});

test("parseMilkSelection keeps thaw method only for thawed and freezer only for fresh", () => {
  assert.deepEqual(parseMilkSelection({ type: "breast", state: "thawed", location: "fridge", thawMethod: "room" }),
    { type: "breast", state: "thawed", location: null, thawMethod: "room" });
  assert.deepEqual(parseMilkSelection({ type: "breast", state: "warmed", location: "freezer", thawMethod: "fridge" }),
    { type: "breast", state: "warmed", location: null });
  assert.deepEqual(parseMilkSelection({ type: "breast", state: "fresh", location: "freezer" }),
    { type: "breast", state: "fresh", location: "freezer" });
});

test("clock labels cover every new state", () => {
  assert.equal(clockLabel("breast", "fresh", "freezer"), "Time frozen");
  assert.equal(clockLabel("breast", "fresh", "fridge"), "Time pumped");
  assert.equal(clockLabel("breast", "thawed", null, "fridge"), "Time completely thawed");
  assert.equal(clockLabel("breast", "thawed", null, "room"), "Time brought to room temperature");
});

test("describeMilk names freezer and the thaw method", () => {
  assert.equal(describeMilk(breast("fresh", "freezer")), "Breast milk · Fresh · Freezer");
  assert.equal(describeMilk(breast("thawed", null, "fridge")), "Breast milk · Thawed · In the fridge");
});

const ids = (selection: MilkSelection) => milkWarnings(selection).map((w) => w.id);

test("each warning fires for its own combination only", () => {
  assert.deepEqual(ids(breast("leftover")), [1]);
  assert.deepEqual(ids(formula("leftover")), [2]);
  assert.deepEqual(ids(formula("fresh", "freezer")), [3]);
  assert.deepEqual(ids({ ...formula("thawed"), thawMethod: "fridge" }), [3]);
  assert.deepEqual(ids(breast("thawed", null, "fridge")), [4]);
  assert.deepEqual(ids(breast("warmed")), [5]);
});

test("no warning for fresh breast milk in room, fridge or freezer, or ordinary formula", () => {
  for (const location of ["room", "fridge", "freezer"] as const) assert.deepEqual(ids(breast("fresh", location)), [], location);
  assert.deepEqual(ids(formula("fresh", "room")), []);
  assert.deepEqual(ids(formula("fresh", "fridge")), []);
  assert.deepEqual(ids(formula("warmed")), []);
});

test("only the formula-frozen rule blocks saving; advisory wording is never 'official'", () => {
  assert.equal(isSaveBlocked(formula("fresh", "freezer")), true);
  for (const selection of [breast("leftover"), formula("leftover"), breast("thawed", null, "room"), breast("warmed")]) {
    assert.equal(isSaveBlocked(selection), false);
  }
  const advisory = MILK_WARNINGS.filter((w) => w.severity === "advisory");
  assert.deepEqual(advisory.map((w) => w.id), [5]);
  for (const w of advisory) {
    assert.match(w.message, /not recommended/);
    assert.doesNotMatch(w.message, /official/i);
  }
  assert.equal(new Set(MILK_WARNINGS.map((w) => w.id)).size, 5);
});

test("the help-sheet expiry table covers breast and formula rows", () => {
  assert.ok(EXPIRY_TABLE.some((r) => r.milk === "Breast milk" && r.situation.includes("freezer") && r.window.startsWith("6 months")));
  assert.ok(EXPIRY_TABLE.some((r) => r.milk === "Formula" && r.window === "1 hour"));
  assert.ok(EXPIRY_TABLE.every((r) => r.clock.startsWith("Time")));
});
