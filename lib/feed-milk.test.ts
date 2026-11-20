import { test } from "node:test";
import assert from "node:assert/strict";
import {
  LATER_EVENTS_MESSAGE, cacheWithoutLast, canUnlinkFeedMilk, eligibleBatches, feedMilkSummary, isFeedMilkOutcome,
  planFeedMilk, planNewMilkWithFeed,
} from "./feed-milk.ts";
import { deriveBatch, type LifecycleEvent, type MilkEventKind } from "./milk-lifecycle.ts";
import { NOTIFICATION_KINDS } from "./notifications/registry.ts";

const MIN = 60_000;
const HOUR = 60 * MIN;
const PUMP = new Date("2026-11-19T02:45:00.000Z"); // 10:45 AM Manila, room deadline 2:45 PM
const at = (offsetMs: number) => new Date(PUMP.getTime() + offsetMs);
const ev = (kind: MilkEventKind, offsetMs: number): LifecycleEvent => ({ kind, at: at(offsetMs) });
const iso = (d: Date) => d.toISOString();

// ---- eligible batches ----

test("eligible batches exclude finished, discarded and expired-at-the-feed-time, soonest discard-by first", () => {
  const batches = [
    { id: "fridge", type: "breast" as const, events: [ev("pumped", 0), ev("moved_fridge", MIN)] }, // 4 days
    { id: "room", type: "breast" as const, events: [ev("pumped", 0)] }, // 4h
    { id: "done", type: "breast" as const, events: [ev("pumped", 0), ev("finished", 30 * MIN)] },
    { id: "gone", type: "breast" as const, events: [ev("pumped", 0), ev("discarded", 30 * MIN)] },
    { id: "formula", type: "formula" as const, events: [ev("pumped", 0)] }, // 2h
  ];
  assert.deepEqual(eligibleBatches(batches, at(HOUR)).map((b) => b.id), ["formula", "room", "fridge"]);
  assert.deepEqual(eligibleBatches(batches, at(3 * HOUR)).map((b) => b.id), ["room", "fridge"], "formula expired at 2h");
  assert.deepEqual(eligibleBatches(batches, at(4 * HOUR)).map((b) => b.id), ["fridge"], "room expired at exactly 4h");
});

test("a batch with a step later than the feed time, or a broken history, is not offered", () => {
  const later = [{ id: "a", type: "breast" as const, events: [ev("pumped", 0), ev("warmed", 2 * HOUR)] }];
  assert.deepEqual(eligibleBatches(later, at(HOUR)), [], "feed before its last step");
  assert.deepEqual(eligibleBatches(later, at(2 * HOUR)).map((b) => b.id), ["a"]);
  assert.deepEqual(eligibleBatches([{ id: "x", type: "breast", events: [ev("warmed", 0)] }], at(HOUR)), []);
});

// ---- outcome through the lifecycle rules ----

test("finished and leftover use the feed's time; an expired-at-feed-time batch is refused with a clear message", () => {
  const now = at(5 * HOUR);
  assert.equal(planFeedMilk("breast", [ev("pumped", 0)], "finished", at(HOUR), now).status, "finished");
  assert.throws(() => planFeedMilk("breast", [ev("pumped", 0)], "finished", at(4 * HOUR), now), /expired/);
  assert.throws(() => planFeedMilk("breast", [ev("pumped", 0)], "leftover", at(4 * HOUR + MIN), now), /expired/);
  assert.throws(() => planFeedMilk("breast", [ev("pumped", 0)], "leftover", at(6 * HOUR), now), /in the future/);
  assert.throws(() => planFeedMilk("breast", [ev("pumped", 0), ev("warmed", 2 * HOUR)], "leftover", at(HOUR), now), /earlier than the previous/);
});

test("leftover through a feed gets the cap: leftover at 2:40 PM on a 2:45 PM deadline stays 2:45 PM", () => {
  const now = at(5 * HOUR);
  assert.equal(iso(planFeedMilk("breast", [ev("pumped", 0)], "leftover", at(4 * HOUR - 5 * MIN), now).discardBy), iso(at(4 * HOUR)));
  assert.equal(iso(planFeedMilk("breast", [ev("pumped", 0)], "leftover", at(HOUR), now).discardBy), iso(at(3 * HOUR)));
  assert.equal(iso(planFeedMilk("formula", [ev("pumped", 0)], "leftover", at(90 * MIN), now).discardBy), iso(at(2 * HOUR)), "formula 1h window, capped");
});

// ---- new milk with the feed (one unit) ----

test("new milk with a feed is validated as a whole: events, outcome and deadline", () => {
  const now = at(3 * HOUR);
  const plan = planNewMilkWithFeed({ type: "breast", location: "fridge", pumpedAt: at(0), outcome: "leftover", feedAt: at(HOUR), now });
  assert.deepEqual(plan.events.map((e) => e.kind), ["pumped", "moved_fridge", "leftover"]);
  assert.equal(plan.batch.status, "leftover");
  assert.equal(iso(plan.batch.discardBy), iso(at(3 * HOUR)));
  assert.deepEqual(planNewMilkWithFeed({ type: "breast", location: "room", pumpedAt: at(0), outcome: "finished", feedAt: at(HOUR), now }).events.map((e) => e.kind), ["pumped", "finished"]);
});

test("a failing new-milk plan throws before anything could be written (no orphan batch)", () => {
  const now = at(3 * HOUR);
  const base = { type: "breast" as const, location: "room" as const, pumpedAt: at(0), outcome: "finished" as const, feedAt: at(HOUR), now };
  assert.throws(() => planNewMilkWithFeed({ ...base, pumpedAt: at(4 * HOUR) }), /in the future/, "pump time in the future");
  assert.throws(() => planNewMilkWithFeed({ ...base, feedAt: at(-HOUR) }), /earlier than the previous/, "feed before the pump");
  assert.throws(() => planNewMilkWithFeed({ ...base, now: at(5 * HOUR), feedAt: at(4 * HOUR + MIN) }), /expired/, "room milk used after 4h");
  assert.throws(() => planNewMilkWithFeed({ ...base, type: "formula", location: "freezer" }), /isn't possible/, "formula is never frozen");
});

// ---- edit and delete voiding rules ----

test("the link can be removed only while the feed's event is still the batch's last", () => {
  assert.equal(canUnlinkFeedMilk(["p", "f"], "f"), true);
  assert.equal(canUnlinkFeedMilk(["p", "f", "later"], "f"), false);
  assert.equal(canUnlinkFeedMilk(["p"], null), true, "a feed with no milk link");
  assert.match(LATER_EVENTS_MESSAGE, /later steps/);
});

test("removing the feed's event restores the batch's earlier status and discard-by", () => {
  const events = [ev("pumped", 0), ev("moved_fridge", MIN), ev("leftover", HOUR)];
  const before = deriveBatch("breast", events.slice(0, -1));
  const cols = cacheWithoutLast("breast", events);
  assert.equal(cols.status, before.status);
  assert.equal(cols.discard_by, iso(before.discardBy));
  assert.deepEqual([cols.closed_at, cols.closed_reason], [null, null]);
});

// ---- skip path, labels, notifications ----

test("the skip path needs none of this: only finished and leftover are outcomes, and the chip text reads naturally", () => {
  assert.equal(isFeedMilkOutcome("finished"), true);
  assert.equal(isFeedMilkOutcome("leftover"), true);
  for (const bad of ["", "skip", "discarded", null, undefined]) assert.equal(isFeedMilkOutcome(bad), false, String(bad));
  assert.equal(feedMilkSummary("breast", "leftover"), "Breast milk, leftover");
  assert.equal(feedMilkSummary("formula", "finished"), "Formula, finished");
});

test("notifications still ignore milk a feed closed (finished) and keep the earlier key for leftover", () => {
  const milkKind = NOTIFICATION_KINDS.find((k) => k.id === "milk_expiring")!;
  const finished = planFeedMilk("breast", [ev("pumped", 0)], "finished", at(HOUR), at(2 * HOUR));
  const entry = (b: typeof finished) => ({
    id: "m1", milk_type: "breast" as const, milk_state: "fresh" as const, milk_location: "room" as const, milk_thaw_method: null,
    discard_by: b.discardBy.toISOString(), milk_closed_at: b.closedAt ? b.closedAt.toISOString() : null,
  });
  const run = (b: typeof finished, nowMs: number) => milkKind.findDue({
    window: { from: new Date(nowMs - 15 * MIN), to: new Date(nowMs) }, data: {
      babyId: "b", babyName: "K", birthDate: null, appointments: [], medications: [], givenDoses: new Set(), milkEntries: [entry(b)],
    }, prefs: undefined as never, utcOffset: "+08:00",
  }).items.length;
  assert.equal(run(finished, at(4 * HOUR - 10 * MIN).getTime()), 0, "closed by the feed: no alert");
  const leftover = planFeedMilk("breast", [ev("pumped", 0)], "leftover", at(HOUR), at(2 * HOUR));
  assert.equal(run(leftover, leftover.discardBy.getTime() - 10 * MIN), 1, "leftover keeps its (earlier) deadline and alerts once");
});

// ---- the picker's form fields ----

import { milkInUseMessage, parseFeedMilkForm } from "./feed-milk.ts";
const form = (fields: Record<string, string>) => (name: string) => fields[name] ?? null;

test("a feed saved without touching milk submits nothing the server acts on", () => {
  assert.deepEqual(parseFeedMilkForm(form({})), { mode: "untouched" });
  assert.deepEqual(parseFeedMilkForm(form({ milk_field: "1", milk_choice: "keep" })), { mode: "untouched" });
  assert.deepEqual(parseFeedMilkForm(form({ milk_field: "1", milk_choice: "none" })), { mode: "none" });
});

test("batch and new-milk choices are parsed, defaulting to Finished, and half-filled ones are refused", () => {
  assert.deepEqual(parseFeedMilkForm(form({ milk_field: "1", milk_choice: "batch:abc" })), { mode: "batch", batchId: "abc", outcome: "finished" });
  assert.deepEqual(
    parseFeedMilkForm(form({ milk_field: "1", milk_choice: "new", milk_outcome: "leftover", new_milk_type: "breast", new_milk_location: "fridge", new_milk_pumped_at: "2026-11-20T08:00" })),
    { mode: "new", type: "breast", location: "fridge", pumpedLocal: "2026-11-20T08:00", outcome: "leftover" },
  );
  assert.throws(() => parseFeedMilkForm(form({ milk_field: "1", milk_choice: "batch:abc", milk_outcome: "discarded" })), /Finished or Leftover/);
  assert.throws(() => parseFeedMilkForm(form({ milk_field: "1", milk_choice: "new", new_milk_type: "breast" })), /pumped/);
  assert.throws(() => parseFeedMilkForm(form({ milk_field: "1", milk_choice: "new", new_milk_type: "soy" })), /breast milk or formula/);
});

test("deleting a milk batch that feeds still point at is refused with a clear message", () => {
  assert.match(milkInUseMessage(1), /used on a feed note.*Remove it from that feed first/);
  assert.match(milkInUseMessage(3), /3 feed notes.*those feeds/);
});
