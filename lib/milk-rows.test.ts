import { test } from "node:test";
import assert from "node:assert/strict";
import { MILK_WATCH_ERROR, isShownOnToday, milkWatchView } from "./milk-rows.ts";

const NOW = new Date("2026-11-20T05:13:00.000Z"); // 1:13 PM Manila
const row = (events: [string, string][], extra: object = {}) => ({
  kind: "milk", milk_type: "breast" as const, milk_closed_at: null, discard_by: null,
  milk_events: events.map(([kind, at]) => ({ kind, at })), ...extra,
});
const PUMPED = ["pumped", "2026-11-20T02:45:00.000Z"] as [string, string]; // 10:45 AM

test("the reported case: a warmed batch with discard-by 3:07 PM at 1:13 PM is open and shown", () => {
  const warmed = row([PUMPED, ["warmed", "2026-11-20T04:07:00.000Z"]], { discard_by: "2026-11-20T07:07:00.000Z" });
  assert.equal(isShownOnToday(warmed, NOW), true);
  const view = milkWatchView({ data: [{ ...warmed, milk_location: null }], error: null }, NOW);
  assert.equal(view.kind, "ok");
  if (view.kind === "ok") assert.equal(view.open.length, 1, "warmed milk is in the open list");
});

test("Today hides finished, discarded and expired milk, and keeps every open status", () => {
  assert.equal(isShownOnToday(row([PUMPED, ["finished", "2026-11-20T03:30:00.000Z"]]), NOW), false);
  assert.equal(isShownOnToday(row([PUMPED, ["discarded", "2026-11-20T03:30:00.000Z"]]), NOW), false);
  assert.equal(isShownOnToday(row([["pumped", "2026-11-20T00:00:00.000Z"]]), NOW), false, "room milk past 4 hours is expired");
  assert.equal(isShownOnToday(row([PUMPED]), NOW), true, "fresh");
  assert.equal(isShownOnToday(row([PUMPED, ["leftover", "2026-11-20T04:30:00.000Z"]]), NOW), true, "leftover");
  assert.equal(isShownOnToday(row([PUMPED, ["moved_fridge", "2026-11-20T03:00:00.000Z"]]), NOW), true, "fridge");
  assert.equal(isShownOnToday(row([PUMPED, ["moved_freezer", "2026-11-20T03:00:00.000Z"]]), NOW), true, "frozen");
  assert.equal(isShownOnToday(row([PUMPED, ["moved_freezer", "2026-11-20T03:00:00.000Z"], ["thawed_fridge", "2026-11-20T04:00:00.000Z"]]), NOW), true, "thawed");
});

test("frozen milk past its 6 month best-by is still shown until the hard deadline", () => {
  const old = row([["pumped", "2026-04-01T00:00:00.000Z"], ["moved_freezer", "2026-04-01T00:00:00.000Z"]]);
  assert.equal(isShownOnToday(old, NOW), true);
});

test("non-milk rows are never hidden, and an unreadable trace falls back to the cached columns", () => {
  assert.equal(isShownOnToday({ kind: "feed" }, NOW), true);
  assert.equal(isShownOnToday({ kind: "pee", milk_closed_at: "2026-11-20T00:00:00.000Z" }, NOW), true);
  assert.equal(isShownOnToday({ kind: "milk", milk_type: "breast", milk_events: [], milk_closed_at: "2026-11-20T03:00:00.000Z" }, NOW), false);
  assert.equal(isShownOnToday({ kind: "milk", milk_type: "breast", milk_events: null, discard_by: "2026-11-20T07:00:00.000Z" }, NOW), true);
  assert.equal(isShownOnToday({ kind: "milk", milk_type: "breast", milk_events: null }, NOW), true, "nothing to judge by: stay visible");
  assert.equal(isShownOnToday(row([["warmed", "2026-11-20T04:00:00.000Z"]], { discard_by: "2026-11-20T01:00:00.000Z" }), NOW), false, "broken trace, cached discard-by passed");
});

test("voided events are ignored when judging a batch", () => {
  const undone = row([PUMPED]);
  undone.milk_events.push({ kind: "finished", at: "2026-11-20T03:30:00.000Z", voided_at: "2026-11-20T04:00:00.000Z" } as never);
  assert.equal(isShownOnToday(undone, NOW), true);
});

test("a failed query is an error state, never the empty list", () => {
  const failed = milkWatchView({ data: null, error: { message: "PGRST201" } }, NOW);
  assert.deepEqual(failed, { kind: "error", message: MILK_WATCH_ERROR });
  assert.equal(milkWatchView({ data: [], error: { message: "x" } }, NOW).kind, "error", "an error wins over data");
  assert.equal(milkWatchView({ data: null, error: null }, NOW).kind, "error", "no data and no error is still not empty");
  const empty = milkWatchView({ data: [], error: null }, NOW);
  assert.deepEqual(empty.kind === "ok" && [empty.live.length, empty.recentlyClosed.length], [0, 0]);
});

test("watch view splits open, freezer stash and recently closed (newest closed first, older than 24h dropped)", () => {
  const log = (id: string, closed: string | null, location: string | null) => ({ id, milk_closed_at: closed, milk_location: location });
  const view = milkWatchView({ error: null, data: [
    log("room", null, "room"), log("frozen", null, "freezer"),
    log("c1", "2026-11-20T03:00:00.000Z", null), log("c2", "2026-11-20T04:00:00.000Z", null), log("old", "2026-11-18T04:00:00.000Z", null),
  ] }, NOW);
  assert.ok(view.kind === "ok");
  assert.deepEqual([view.open.map((l) => l.id), view.stash.map((l) => l.id), view.recentlyClosed.map((l) => l.id)], [["room"], ["frozen"], ["c2", "c1"]]);
});
