import { test } from "node:test";
import assert from "node:assert/strict";
import {
  clockLabel, computeDiscardBy, formatRemaining, milkStatus, parseMilkSelection, toLocalInputValue,
  type MilkLocation, type MilkState, type MilkType,
} from "./milk.ts";

const HOUR = 3_600_000;
const START = new Date("2026-11-19T06:00:00.000Z"); // 2:00 PM Asia/Manila

const hoursAfterStart = (type: MilkType, state: MilkState, location: MilkLocation | null) =>
  (computeDiscardBy({ type, state, location, clockStart: START }).getTime() - START.getTime()) / HOUR;

test("every rule row gives the documented window", () => {
  assert.equal(hoursAfterStart("breast", "fresh", "room"), 4);
  assert.equal(hoursAfterStart("breast", "fresh", "fridge"), 4 * 24);
  assert.equal(hoursAfterStart("breast", "warmed", null), 2);
  assert.equal(hoursAfterStart("breast", "leftover", null), 2);
  assert.equal(hoursAfterStart("formula", "fresh", "room"), 2);
  assert.equal(hoursAfterStart("formula", "fresh", "fridge"), 24);
  assert.equal(hoursAfterStart("formula", "warmed", null), 1);
  assert.equal(hoursAfterStart("formula", "leftover", null), 1);
});

test("B1: breast + fresh + room at 2:00 PM is discarded by 6:00 PM", () => {
  const out = computeDiscardBy({ type: "breast", state: "fresh", location: "room", clockStart: START });
  assert.equal(out.toISOString(), "2026-11-19T10:00:00.000Z");
});

test("B2: breast leftover finished 3:00 PM is discarded by 5:00 PM", () => {
  const finished = new Date("2026-11-19T07:00:00.000Z");
  const out = computeDiscardBy({ type: "breast", state: "leftover", location: null, clockStart: finished });
  assert.equal(out.toISOString(), "2026-11-19T09:00:00.000Z");
});

test("B3: formula leftover started 3:00 PM is discarded by 4:00 PM", () => {
  const started = new Date("2026-11-19T07:00:00.000Z");
  const out = computeDiscardBy({ type: "formula", state: "leftover", location: null, clockStart: started });
  assert.equal(out.toISOString(), "2026-11-19T08:00:00.000Z");
});

test("does not mutate the clock start", () => {
  const start = new Date(START);
  computeDiscardBy({ type: "breast", state: "fresh", location: "room", clockStart: start });
  assert.equal(start.getTime(), START.getTime());
});

test("a fridge window that crosses a month boundary stays exact", () => {
  const start = new Date("2026-11-28T06:00:00.000Z");
  const out = computeDiscardBy({ type: "breast", state: "fresh", location: "fridge", clockStart: start });
  assert.equal(out.toISOString(), "2026-12-02T06:00:00.000Z");
});

test("B8: fresh milk without a location is rejected", () => {
  assert.throws(
    () => computeDiscardBy({ type: "formula", state: "fresh", location: null, clockStart: START }),
    /storage place/,
  );
  assert.throws(
    () => parseMilkSelection({ type: "formula", state: "fresh", location: null }),
    /storage place/,
  );
});

test("parseMilkSelection drops a stray location for warmed and leftover", () => {
  assert.deepEqual(parseMilkSelection({ type: "breast", state: "warmed", location: "fridge" }),
    { type: "breast", state: "warmed", location: null });
  assert.deepEqual(parseMilkSelection({ type: "formula", state: "leftover", location: "room" }),
    { type: "formula", state: "leftover", location: null });
});

test("parseMilkSelection keeps a valid fresh selection and rejects unknown values", () => {
  assert.deepEqual(parseMilkSelection({ type: "breast", state: "fresh", location: "fridge" }),
    { type: "breast", state: "fresh", location: "fridge" });
  assert.throws(() => parseMilkSelection({ type: "goat", state: "fresh", location: "room" }), /breast milk or formula/);
  assert.throws(() => parseMilkSelection({ type: "breast", state: "frozen", location: null }), /fresh, warmed, leftover or thawed/);
  assert.throws(() => parseMilkSelection({ type: null, state: null, location: null }), /breast milk or formula/);
});

test("clock labels match the meaning of the time for each state", () => {
  assert.equal(clockLabel("breast", "fresh"), "Time pumped");
  assert.equal(clockLabel("formula", "fresh"), "Time prepared");
  assert.equal(clockLabel("breast", "warmed"), "Time warmed");
  assert.equal(clockLabel("formula", "warmed"), "Time warmed");
  assert.equal(clockLabel("breast", "leftover"), "Time baby finished feeding");
  assert.equal(clockLabel("formula", "leftover"), "Time baby started feeding");
});

test("milkStatus boundaries: ok, 30 minutes exactly, just under, at expiry, past expiry", () => {
  const discardBy = new Date("2026-11-19T10:00:00.000Z");
  const at = (offsetMs: number) => milkStatus(discardBy, discardBy.getTime() - offsetMs).status;
  assert.equal(at(HOUR), "ok");
  assert.equal(at(30 * 60_000), "ok");
  assert.equal(at(30 * 60_000 - 1), "soon");
  assert.equal(at(1), "soon");
  assert.equal(at(0), "expired");
  assert.equal(at(-60_000), "expired");
});

test("formatRemaining is compact and never negative", () => {
  assert.equal(formatRemaining(-5000), "0m");
  assert.equal(formatRemaining(30_000), "1m");
  assert.equal(formatRemaining(12 * 60_000), "12m");
  assert.equal(formatRemaining(80 * 60_000), "1h 20m");
  assert.equal(formatRemaining((3 * 24 + 4) * HOUR), "3d 4h");
});

test("toLocalInputValue shows the instant in the given timezone", () => {
  assert.equal(toLocalInputValue(START, "Asia/Manila"), "2026-11-19T14:00");
  assert.equal(toLocalInputValue(new Date("2026-11-19T17:30:00.000Z"), "Asia/Manila"), "2026-11-20T01:30");
});
