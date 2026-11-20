import { test } from "node:test";
import assert from "node:assert/strict";
import {
  MILK_BATCH_STATUSES, MILK_EVENT_KINDS, NEXT_KINDS, RECENTLY_CLOSED_MS, allowedNext, applyEvent, cacheColumns, deriveBatch,
  describeStepLine, effectiveStatus, isPastBestBy, isRecentlyClosed, recentlyClosedCutoff, validateNewEvent,
  type LifecycleEvent, type MilkEventKind,
} from "./milk-lifecycle.ts";
import { computeDiscardBy, type MilkType } from "./milk.ts";

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const PUMP = new Date("2026-11-19T02:45:00.000Z"); // 10:45 AM Manila
const at = (offsetMs: number) => new Date(PUMP.getTime() + offsetMs);
const ev = (kind: MilkEventKind, offsetMs: number): LifecycleEvent => ({ kind, at: at(offsetMs) });
const derive = (type: MilkType, ...events: LifecycleEvent[]) => deriveBatch(type, events);
const iso = (d: Date) => d.toISOString();

// ---- deadlines, one row per rule ----

const BREAST_ROWS: { name: string; events: LifecycleEvent[]; status: string; discardBy: Date }[] = [
  { name: "fresh at room temp: pumped + 4h", events: [ev("pumped", 0)], status: "room", discardBy: at(4 * HOUR) },
  { name: "fresh in fridge: counted from the PUMP time, +4 days", events: [ev("pumped", 0), ev("moved_fridge", HOUR)], status: "fridge", discardBy: at(4 * DAY) },
  { name: "moved to fridge long after pumping is still pumped + 4 days", events: [ev("pumped", 0), ev("moved_fridge", 3 * HOUR + 59 * MIN)], status: "fridge", discardBy: at(4 * DAY) },
  { name: "frozen: frozen time + 6 calendar months (existing freezer rule)", events: [ev("pumped", 0), ev("moved_freezer", HOUR)], status: "freezer", discardBy: new Date("2027-05-19T03:45:00.000Z") },
  { name: "frozen straight from the fridge", events: [ev("pumped", 0), ev("moved_fridge", HOUR), ev("moved_freezer", DAY)], status: "freezer", discardBy: new Date("2027-05-20T02:45:00.000Z") },
  { name: "thawed in fridge: thaw time + 24h", events: [ev("pumped", 0), ev("moved_freezer", HOUR), ev("thawed_fridge", 2 * DAY)], status: "thawed_fridge", discardBy: at(3 * DAY) },
  { name: "thawed at room temp: thaw time + 2h", events: [ev("pumped", 0), ev("moved_freezer", HOUR), ev("thawed_room", 2 * DAY)], status: "thawed_room", discardBy: at(2 * DAY + 2 * HOUR) },
  { name: "warmed early: warmed + 2h is the shorter deadline", events: [ev("pumped", 0), ev("warmed", HOUR)], status: "warmed", discardBy: at(3 * HOUR) },
  { name: "warmed late never extends the earlier deadline", events: [ev("pumped", 0), ev("warmed", 3 * HOUR + 30 * MIN)], status: "warmed", discardBy: at(4 * HOUR) },
  { name: "warmed from a fridge batch keeps the earlier of the two", events: [ev("pumped", 0), ev("moved_fridge", HOUR), ev("warmed", DAY)], status: "warmed", discardBy: at(DAY + 2 * HOUR) },
  { name: "warmed thawed milk never extends the thaw deadline", events: [ev("pumped", 0), ev("moved_freezer", HOUR), ev("thawed_room", DAY), ev("warmed", DAY + 90 * MIN)], status: "warmed", discardBy: at(DAY + 2 * HOUR) },
  { name: "leftover: leftover time + 2h (11:30 -> 1:30 PM)", events: [ev("pumped", 0), ev("leftover", 45 * MIN)], status: "leftover", discardBy: at(45 * MIN + 2 * HOUR) },
  { name: "leftover after warming never extends the warmed deadline", events: [ev("pumped", 0), ev("warmed", HOUR), ev("leftover", 2 * HOUR)], status: "leftover", discardBy: at(3 * HOUR) },
  { name: "leftover at 2:40 PM on a 2:45 PM deadline is 2:45 PM (capped)", events: [ev("pumped", 0), ev("leftover", 4 * HOUR - 5 * MIN)], status: "leftover", discardBy: at(4 * HOUR) },
  { name: "leftover exactly 2h before the deadline is the deadline", events: [ev("pumped", 0), ev("leftover", 2 * HOUR)], status: "leftover", discardBy: at(4 * HOUR) },
  { name: "leftover a minute later than that is still capped", events: [ev("pumped", 0), ev("leftover", 2 * HOUR + MIN)], status: "leftover", discardBy: at(4 * HOUR) },
  { name: "leftover a minute earlier is leftover + 2h", events: [ev("pumped", 0), ev("leftover", 2 * HOUR - MIN)], status: "leftover", discardBy: at(4 * HOUR - MIN) },
  { name: "leftover from a fridge batch far from its deadline is leftover + 2h", events: [ev("pumped", 0), ev("moved_fridge", HOUR), ev("leftover", 3 * DAY)], status: "leftover", discardBy: at(3 * DAY + 2 * HOUR) },
];

for (const row of BREAST_ROWS) {
  test(`breast: ${row.name}`, () => {
    const batch = derive("breast", ...row.events);
    assert.equal(batch.status, row.status);
    assert.equal(iso(batch.discardBy), iso(row.discardBy));
  });
}

const FORMULA_ROWS: { name: string; events: LifecycleEvent[]; discardBy: Date }[] = [
  { name: "prepared at room temp keeps the existing 2h", events: [ev("pumped", 0)], discardBy: at(2 * HOUR) },
  { name: "fridge keeps the existing 24h from preparing", events: [ev("pumped", 0), ev("moved_fridge", HOUR)], discardBy: at(DAY) },
  { name: "warmed keeps the existing 1h, never extending", events: [ev("pumped", 0), ev("warmed", 90 * MIN)], discardBy: at(2 * HOUR) },
  { name: "warmed early is the 1h window", events: [ev("pumped", 0), ev("warmed", 10 * MIN)], discardBy: at(70 * MIN) },
  { name: "leftover keeps the existing 1h", events: [ev("pumped", 0), ev("leftover", 30 * MIN)], discardBy: at(90 * MIN) },
  { name: "leftover is capped at the earlier deadline too (2h room, leftover at 1h30 gives 2h not 2h30)", events: [ev("pumped", 0), ev("leftover", 90 * MIN)], discardBy: at(2 * HOUR) },
  { name: "leftover just before the 1h window starts to matter", events: [ev("pumped", 0), ev("leftover", 59 * MIN)], discardBy: at(119 * MIN) },
];

for (const row of FORMULA_ROWS) {
  test(`formula: ${row.name}`, () => {
    assert.equal(iso(derive("formula", ...row.events).discardBy), iso(row.discardBy));
  });
}

test("the same starting rows give exactly the discard-by the old single-row rules gave", () => {
  const old = (state: "fresh" | "warmed" | "leftover", location: "room" | "fridge" | null) =>
    computeDiscardBy({ type: "breast", state, location, clockStart: PUMP });
  assert.equal(iso(derive("breast", ev("pumped", 0)).discardBy), iso(old("fresh", "room")));
  assert.equal(iso(derive("breast", ev("pumped", 0), ev("moved_fridge", 0)).discardBy), iso(old("fresh", "fridge")));
  assert.equal(iso(derive("breast", ev("pumped", 0), ev("warmed", 0)).discardBy), iso(old("warmed", null)));
  assert.equal(iso(derive("breast", ev("pumped", 0), ev("leftover", 0)).discardBy), iso(old("leftover", null)));
});

test("freezing on the last day of a long month clamps to a short month's last day", () => {
  const pumped = new Date("2026-08-31T02:45:00.000Z");
  const batch = deriveBatch("breast", [{ kind: "pumped", at: pumped }, { kind: "moved_freezer", at: pumped }]);
  assert.equal(iso(batch.discardBy), "2027-02-28T02:45:00.000Z");
});

// ---- exact boundaries ----

test("moving to the fridge at the last minute works; at the exact room deadline it is rejected", () => {
  const pumped = ev("pumped", 0);
  assert.equal(derive("breast", pumped, ev("moved_fridge", 4 * HOUR - 1)).status, "fridge");
  assert.throws(() => derive("breast", pumped, ev("moved_fridge", 4 * HOUR)), /can't go in the fridge/);
  assert.throws(() => derive("breast", pumped, ev("moved_fridge", 5 * HOUR)), /can't go in the fridge/);
});

test("past the deadline only Discarded is accepted", () => {
  const room = derive("breast", ev("pumped", 0));
  for (const kind of ["moved_freezer", "warmed", "leftover", "finished"] as const) {
    assert.throws(() => applyEvent("breast", room, ev(kind, 4 * HOUR)), /expired/, kind);
  }
  assert.equal(applyEvent("breast", room, ev("discarded", 4 * HOUR)).status, "discarded");
  assert.equal(applyEvent("breast", room, ev("discarded", 9 * HOUR)).status, "discarded");
  assert.equal(applyEvent("breast", room, ev("finished", 4 * HOUR - 1)).status, "finished");
});

test("allowedNext offers only Discarded from the exact deadline on, and nothing once terminal", () => {
  const room = derive("breast", ev("pumped", 0));
  assert.deepEqual(allowedNext("breast", room, at(4 * HOUR - 1)), [...NEXT_KINDS.room]);
  assert.deepEqual(allowedNext("breast", room, at(4 * HOUR)), ["discarded"]);
  assert.deepEqual(allowedNext("breast", derive("breast", ev("pumped", 0), ev("finished", HOUR)), at(2 * HOUR)), []);
  assert.deepEqual(allowedNext("breast", derive("breast", ev("pumped", 0), ev("discarded", HOUR)), at(2 * HOUR)), []);
  assert.equal(effectiveStatus(room, at(4 * HOUR - 1)), "room");
  assert.equal(effectiveStatus(room, at(4 * HOUR)), "expired");
  assert.equal(effectiveStatus(derive("breast", ev("pumped", 0), ev("discarded", 5 * HOUR)), at(9 * HOUR)), "discarded");
});

// ---- the transition table ----

test("the transition table: exactly what each live status may do next", () => {
  assert.deepEqual(NEXT_KINDS.room, ["moved_fridge", "moved_freezer", "warmed", "leftover", "finished", "discarded"]);
  assert.deepEqual(NEXT_KINDS.fridge, ["moved_freezer", "warmed", "leftover", "finished", "discarded"]);
  assert.deepEqual(NEXT_KINDS.freezer, ["thawed_fridge", "thawed_room", "discarded"]);
  assert.deepEqual(NEXT_KINDS.warmed, ["leftover", "finished", "discarded"]);
  assert.deepEqual(NEXT_KINDS.leftover, ["finished", "discarded"]);
  for (const status of ["thawed_fridge", "thawed_room"] as const) {
    assert.deepEqual(NEXT_KINDS[status], ["warmed", "leftover", "finished", "discarded"]);
  }
});

test("thawed, warmed and leftover milk can never go back to the freezer (or any cold storage)", () => {
  for (const status of ["thawed_fridge", "thawed_room", "warmed", "leftover"] as const) {
    assert.ok(!NEXT_KINDS[status].includes("moved_freezer"), `${status} -> freezer`);
    assert.ok(!NEXT_KINDS[status].includes("moved_fridge"), `${status} -> fridge`);
  }
  const histories: LifecycleEvent[][] = [
    [ev("pumped", 0), ev("moved_freezer", HOUR), ev("thawed_fridge", DAY)],
    [ev("pumped", 0), ev("warmed", HOUR)],
    [ev("pumped", 0), ev("leftover", HOUR)],
  ];
  for (const history of histories) {
    const batch = derive("breast", ...history);
    assert.throws(() => applyEvent("breast", batch, { kind: "moved_freezer", at: at(2 * DAY) }), /isn't possible|expired/);
  }
});

test("leftover cannot be warmed, refrigerated or reused: only used up or discarded", () => {
  const leftover = derive("breast", ev("pumped", 0), ev("leftover", HOUR));
  for (const kind of ["warmed", "moved_fridge", "moved_freezer", "leftover", "thawed_fridge"] as const) {
    assert.throws(() => applyEvent("breast", leftover, ev(kind, HOUR + 10 * MIN)), /isn't possible/, kind);
  }
});

test("terminal steps accept nothing; a second pumped step or a first non-pumped step is rejected", () => {
  const done = derive("breast", ev("pumped", 0), ev("finished", HOUR));
  for (const kind of MILK_EVENT_KINDS) assert.throws(() => applyEvent("breast", done, ev(kind, 2 * HOUR)), /already/, kind);
  assert.throws(() => derive("breast", ev("warmed", 0)), /starts with a pumped/);
  assert.throws(() => derive("breast", ev("pumped", 0), ev("pumped", HOUR)), /already pumped/);
  assert.throws(() => deriveBatch("breast", []), /no events/);
});

test("formula is never frozen or thawed, in the table and in the offered actions", () => {
  const room = derive("formula", ev("pumped", 0));
  assert.throws(() => applyEvent("formula", room, ev("moved_freezer", 10 * MIN)), /isn't possible/);
  assert.ok(!allowedNext("formula", room, at(10 * MIN)).includes("moved_freezer"));
  assert.ok(allowedNext("formula", room, at(10 * MIN)).includes("moved_fridge"));
});

test("every status's offered steps are accepted by applyEvent (the UI and the server agree)", () => {
  const starts: { type: MilkType; events: LifecycleEvent[] }[] = [
    { type: "breast", events: [ev("pumped", 0)] },
    { type: "breast", events: [ev("pumped", 0), ev("moved_fridge", MIN)] },
    { type: "breast", events: [ev("pumped", 0), ev("moved_freezer", MIN)] },
    { type: "breast", events: [ev("pumped", 0), ev("moved_freezer", MIN), ev("thawed_fridge", HOUR)] },
    { type: "breast", events: [ev("pumped", 0), ev("moved_freezer", MIN), ev("thawed_room", HOUR)] },
    { type: "breast", events: [ev("pumped", 0), ev("warmed", MIN)] },
    { type: "breast", events: [ev("pumped", 0), ev("leftover", MIN)] },
    { type: "formula", events: [ev("pumped", 0)] },
    { type: "formula", events: [ev("pumped", 0), ev("moved_fridge", MIN)] },
  ];
  for (const { type, events } of starts) {
    const batch = derive(type, ...events);
    const now = at(2 * HOUR);
    for (const kind of allowedNext(type, batch, now)) {
      assert.doesNotThrow(() => validateNewEvent(type, events, { kind, at: at(90 * MIN) }, now), `${type} ${batch.status} -> ${kind}`);
    }
  }
});

// ---- event times: ordering and the future ----

test("an event earlier than the previous step is rejected; the same time is fine", () => {
  const events = [ev("pumped", 0), ev("moved_fridge", HOUR)];
  const now = at(3 * HOUR);
  assert.throws(() => validateNewEvent("breast", events, ev("warmed", 30 * MIN), now), /earlier than the previous step/);
  assert.equal(validateNewEvent("breast", events, ev("warmed", HOUR), now).status, "warmed");
});

test("a future event time is rejected beyond one minute of skew", () => {
  const events = [ev("pumped", 0)];
  const now = at(HOUR);
  assert.throws(() => validateNewEvent("breast", events, ev("leftover", HOUR + 2 * MIN), now), /in the future/);
  assert.doesNotThrow(() => validateNewEvent("breast", events, ev("leftover", HOUR + 30_000), now));
  assert.doesNotThrow(() => validateNewEvent("breast", events, ev("leftover", HOUR), now));
});

// ---- cached columns and history text ----

test("cache columns always satisfy the database's state/location/thaw-method constraint", () => {
  const histories: { type: MilkType; events: LifecycleEvent[] }[] = [
    { type: "breast", events: [ev("pumped", 0)] },
    { type: "breast", events: [ev("pumped", 0), ev("moved_fridge", MIN)] },
    { type: "breast", events: [ev("pumped", 0), ev("moved_freezer", MIN)] },
    { type: "breast", events: [ev("pumped", 0), ev("moved_freezer", MIN), ev("thawed_fridge", HOUR)] },
    { type: "breast", events: [ev("pumped", 0), ev("moved_freezer", MIN), ev("thawed_room", HOUR), ev("finished", 2 * HOUR)] },
    { type: "breast", events: [ev("pumped", 0), ev("warmed", MIN), ev("discarded", HOUR)] },
    { type: "formula", events: [ev("pumped", 0), ev("leftover", MIN)] },
  ];
  for (const { type, events } of histories) {
    const cols = cacheColumns(derive(type, ...events));
    assert.equal(cols.state === "fresh", cols.location !== null, "location exactly when fresh");
    assert.equal(cols.state === "thawed", cols.thaw_method !== null, "thaw method exactly when thawed");
    assert.ok(!(type === "formula" && (cols.location === "freezer" || cols.state === "thawed")));
    assert.ok(MILK_BATCH_STATUSES.includes(cols.status));
    assert.equal(cols.closed_at !== null, cols.closed_reason !== null);
  }
  const finished = cacheColumns(derive("breast", ev("pumped", 0), ev("finished", HOUR)));
  assert.deepEqual([finished.status, finished.closed_reason, finished.location], ["finished", "finished", "room"]);
  assert.equal(finished.closed_at, iso(at(HOUR)));
});

test("History lines read like the plan: time, step and the resulting discard-by", () => {
  const batch = derive("breast", ev("pumped", 0), ev("leftover", 45 * MIN));
  const now = at(HOUR);
  const lines = batch.steps.map((step) => describeStepLine("breast", step, now, "Asia/Manila"));
  assert.deepEqual(lines, ["10:45 AM Pumped, room temp, discard by 2:45 PM", "11:30 AM Leftover, discard by 1:30 PM"]);
  const done = derive("formula", ev("pumped", 0), ev("finished", HOUR));
  assert.equal(describeStepLine("formula", done.steps[0], now, "Asia/Manila"), "10:45 AM Prepared, room temp, discard by 12:45 PM");
  assert.equal(describeStepLine("formula", done.steps[1], now, "Asia/Manila"), "11:45 AM Finished");
});

// ---- frozen milk: best by 6 months, expired only after 12 ----

const FROZEN_AT = "2026-11-19T03:45:00.000Z"; // pumped 10:45 AM, frozen an hour later
const frozen = () => derive("breast", ev("pumped", 0), ev("moved_freezer", HOUR));
const iso6 = new Date("2027-05-19T03:45:00.000Z"); // 6 months after FROZEN_AT (best by)
const iso12 = new Date("2027-11-19T03:45:00.000Z"); // 12 months after FROZEN_AT (expires)

test("frozen milk: discard-by stays the 6-month best-by, and the hard deadline is 12 months", () => {
  const batch = frozen();
  assert.equal(iso(batch.discardBy), iso(iso6));
  assert.equal(iso(batch.hardDeadline), iso(iso12));
  assert.equal(iso(new Date(FROZEN_AT)), iso(at(HOUR)));
});

test("every non-frozen batch has a hard deadline equal to its discard-by", () => {
  for (const events of [
    [ev("pumped", 0)], [ev("pumped", 0), ev("moved_fridge", HOUR)], [ev("pumped", 0), ev("warmed", HOUR)],
    [ev("pumped", 0), ev("leftover", HOUR)], [ev("pumped", 0), ev("moved_freezer", HOUR), ev("thawed_fridge", DAY)],
  ]) {
    const batch = derive("breast", ...events);
    assert.equal(iso(batch.hardDeadline), iso(batch.discardBy), batch.status);
  }
});

test("between 6 and 12 months frozen it is past best quality, not expired, and Thaw is still offered", () => {
  const batch = frozen();
  const atMonths = (months: number) => new Date(Date.UTC(2026 + Math.floor((10 + months) / 12), (10 + months) % 12, 19, 3, 45));
  assert.equal(isPastBestBy(batch, new Date(iso6.getTime() - 1)), false, "just before 6 months");
  assert.equal(isPastBestBy(batch, iso6), true, "exactly 6 months");
  assert.equal(isPastBestBy(batch, atMonths(9)), true);
  assert.equal(isPastBestBy(batch, new Date(iso12.getTime() - 1)), true, "a moment before 12 months");
  assert.equal(isPastBestBy(batch, iso12), false, "expired, not merely past best");

  for (const now of [iso6, atMonths(9), new Date(iso12.getTime() - 1)]) {
    assert.deepEqual(allowedNext("breast", batch, now), ["thawed_fridge", "thawed_room", "discarded"], iso(now));
    assert.equal(effectiveStatus(batch, now), "freezer", iso(now));
  }
});

test("thawing past the 6-month best-by works and gets the normal thaw deadline", () => {
  const sevenMonths = new Date("2027-06-19T03:45:00.000Z");
  const thawed = applyEvent("breast", frozen(), { kind: "thawed_fridge", at: sevenMonths });
  assert.equal(thawed.status, "thawed_fridge");
  assert.equal(iso(thawed.discardBy), iso(new Date(sevenMonths.getTime() + DAY)));
  const justBefore = applyEvent("breast", frozen(), { kind: "thawed_room", at: new Date(iso12.getTime() - 1) });
  assert.equal(justBefore.status, "thawed_room");
});

test("at 12 months frozen it is expired: only Discarded is offered and accepted", () => {
  const batch = frozen();
  assert.deepEqual(allowedNext("breast", batch, iso12), ["discarded"]);
  assert.equal(effectiveStatus(batch, iso12), "expired");
  assert.throws(() => applyEvent("breast", batch, { kind: "thawed_fridge", at: iso12 }), /expired/);
  assert.throws(() => applyEvent("breast", batch, { kind: "thawed_room", at: new Date(iso12.getTime() + DAY) }), /expired/);
  assert.equal(applyEvent("breast", batch, { kind: "discarded", at: new Date(iso12.getTime() + DAY) }).status, "discarded");
  assert.equal(applyEvent("breast", batch, { kind: "discarded", at: new Date(iso6.getTime() + DAY) }).status, "discarded");
});

test("the 12-month deadline is calendar-based and keeps the 6-month rule as the best-by", () => {
  const leap = new Date("2028-02-29T02:45:00.000Z");
  const batch = deriveBatch("breast", [{ kind: "pumped", at: leap }, { kind: "moved_freezer", at: leap }]);
  assert.equal(iso(batch.hardDeadline), "2029-02-28T02:45:00.000Z");
  assert.equal(iso(batch.discardBy), "2028-08-29T02:45:00.000Z");
});

test("frozen history lines say best by, not discard by", () => {
  const batch = frozen();
  const line = describeStepLine("breast", batch.steps[1], at(2 * HOUR), "Asia/Manila");
  assert.match(line, /^11:45 AM Frozen, best by /);
  assert.ok(!line.includes("discard by"));
});

// ---- closed batches stay visible for 24 hours ----

test("a closed batch is recently closed for less than 24h, and drops off at exactly 24h", () => {
  const closedAt = at(HOUR);
  assert.equal(isRecentlyClosed(closedAt, closedAt), true, "just closed");
  assert.equal(isRecentlyClosed(closedAt, new Date(closedAt.getTime() + RECENTLY_CLOSED_MS - 1)), true, "1 ms before 24h");
  assert.equal(isRecentlyClosed(closedAt, new Date(closedAt.getTime() + RECENTLY_CLOSED_MS)), false, "exactly 24h");
  assert.equal(isRecentlyClosed(closedAt, new Date(closedAt.getTime() + RECENTLY_CLOSED_MS + 1)), false, "after 24h");
  assert.equal(isRecentlyClosed(closedAt, new Date(closedAt.getTime() - MIN)), true, "clock skew: closed a minute in the future");
});

test("the query cutoff and the in-code check agree at the boundary", () => {
  const now = at(30 * HOUR);
  const cutoff = recentlyClosedCutoff(now);
  assert.equal(iso(cutoff), iso(new Date(now.getTime() - RECENTLY_CLOSED_MS)));
  const closedAtCutoff = cutoff;
  const closedJustAfter = new Date(cutoff.getTime() + 1);
  // the database filter is closed_at > cutoff
  assert.equal(closedAtCutoff.getTime() > cutoff.getTime(), isRecentlyClosed(closedAtCutoff, now));
  assert.equal(closedJustAfter.getTime() > cutoff.getTime(), isRecentlyClosed(closedJustAfter, now));
});

// ---- undo restores the earlier state ----

test("undoing Finished or Discarded restores the status, the discard-by and clears the closed columns", () => {
  const histories: { name: string; type: MilkType; base: LifecycleEvent[]; terminal: LifecycleEvent }[] = [
    { name: "warmed then finished", type: "breast", base: [ev("pumped", 0), ev("warmed", HOUR)], terminal: ev("finished", 2 * HOUR) },
    { name: "fridge then discarded early", type: "breast", base: [ev("pumped", 0), ev("moved_fridge", HOUR)], terminal: ev("discarded", DAY) },
    { name: "leftover then finished", type: "breast", base: [ev("pumped", 0), ev("leftover", HOUR)], terminal: ev("finished", 90 * MIN) },
    { name: "thawed then discarded", type: "breast", base: [ev("pumped", 0), ev("moved_freezer", HOUR), ev("thawed_fridge", DAY)], terminal: ev("discarded", DAY + 2 * HOUR) },
    { name: "formula finished", type: "formula", base: [ev("pumped", 0)], terminal: ev("finished", 30 * MIN) },
  ];
  for (const { name, type, base, terminal } of histories) {
    const before = derive(type, ...base);
    const closed = derive(type, ...base, terminal);
    assert.ok(closed.closedAt, `${name}: closed`);
    const undone = deriveBatch(type, [...base, terminal].slice(0, -1));
    assert.equal(undone.status, before.status, `${name}: status`);
    assert.equal(iso(undone.discardBy), iso(before.discardBy), `${name}: discard_by`);
    assert.equal(undone.closedAt, null, `${name}: not closed`);
    const cols = cacheColumns(undone);
    assert.deepEqual([cols.closed_at, cols.closed_reason], [null, null], `${name}: cached closed columns cleared`);
    assert.equal(cols.status, before.status);
    assert.equal(cols.discard_by, iso(before.discardBy));
    // and the batch is live again: its steps are offered once more
    assert.ok(allowedNext(type, undone, terminal.at).length > 0 || terminal.at.getTime() >= undone.hardDeadline.getTime(), name);
  }
});

test("undoing a Discarded that happened after expiry brings back an expired batch with only Discarded offered", () => {
  const undone = deriveBatch("breast", [ev("pumped", 0), ev("discarded", 5 * HOUR)].slice(0, -1));
  assert.equal(undone.status, "room");
  assert.equal(iso(undone.discardBy), iso(at(4 * HOUR)));
  assert.equal(effectiveStatus(undone, at(5 * HOUR)), "expired");
  assert.deepEqual(allowedNext("breast", undone, at(5 * HOUR)), ["discarded"]);
});

test("after undoing a close, a different step can be recorded", () => {
  const undone = derive("breast", ev("pumped", 0), ev("warmed", HOUR));
  const next = validateNewEvent("breast", [ev("pumped", 0), ev("warmed", HOUR)], ev("leftover", 2 * HOUR), at(3 * HOUR));
  assert.equal(undone.status, "warmed");
  assert.equal(next.status, "leftover");
  assert.equal(iso(next.discardBy), iso(at(3 * HOUR)), "capped at the warmed deadline");
});
