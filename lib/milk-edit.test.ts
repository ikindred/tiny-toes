import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import {
  AMOUNT_LIMITS, canEditMilk, checkAmountAgainstFed, describeCorrection, describeImpact, effectiveEvents, FEED_STEP_MESSAGE, parseAmount, planBatchEdit, planStepEdit,
  type BatchValues, type Correction, type EffectiveEvent, type StoredEvent,
} from "./milk-edit.ts";
import { deriveBatch } from "./milk-lifecycle.ts";

const TZ = "Asia/Manila";
const OFFSET = "+08:00";
const at = (local: string) => new Date(`${local}:00+08:00`);
const iso = (local: string) => at(local).toISOString();
const NOW = at("2026-11-20T21:30");
const ctx = { now: NOW, timeZone: TZ, utcOffset: OFFSET };

const stored = (id: string, kind: string, local: string, seq: number, extra: Partial<StoredEvent> = {}): StoredEvent => ({ id, kind, at: iso(local), seq, ...extra });
const EVENTS: StoredEvent[] = [
  stored("e1", "pumped", "2026-11-20T20:00", 1),
  stored("e2", "moved_fridge", "2026-11-20T20:00", 2),
  stored("e3", "warmed", "2026-11-20T21:00", 3),
];
const BREAST: BatchValues = { type: "breast", amount: 100, unit: "ml", note: null };
const eff = (list: StoredEvent[] = EVENTS, corrections = [] as Parameters<typeof effectiveEvents>[1]): EffectiveEvent[] => effectiveEvents(list, corrections);

// ---- corrections laid over events ----

test("the state is the original events with corrections applied; the originals are untouched", () => {
  const before = JSON.stringify(EVENTS);
  const corrections: Correction[] = [
    { seq: 1, target_event_id: "e3", changes: { at: { old: iso("2026-11-20T21:00"), new: iso("2026-11-20T21:10") } } },
    { seq: 2, target_event_id: "e3", changes: { at: { old: iso("2026-11-20T21:10"), new: iso("2026-11-20T21:15") } } },
    { seq: 3, target_event_id: null, changes: { amount: { old: 100, new: 120 } } },
  ];
  const events = effectiveEvents(EVENTS, corrections);
  assert.equal(events[2].at, iso("2026-11-20T21:15"), "the latest correction wins");
  assert.deepEqual(events[2].editedFrom, [iso("2026-11-20T21:00"), iso("2026-11-20T21:10")], "every earlier value is kept for the marker");
  assert.deepEqual(events[0].editedFrom, []);
  assert.equal(JSON.stringify(EVENTS), before, "append-only: the input is never changed");
  assert.deepEqual(effectiveEvents(EVENTS, []).map((e) => e.id), ["e1", "e2", "e3"]);
});

test("voided events are left out and the order stays the original order", () => {
  const list = [...EVENTS, stored("e4", "finished", "2026-11-20T21:20", 4, { voided_at: "2026-11-20T21:25:00Z" })];
  assert.deepEqual(effectiveEvents(list, []).map((e) => e.id), ["e1", "e2", "e3"]);
  assert.deepEqual(effectiveEvents([...EVENTS].reverse(), []).map((e) => e.id), ["e1", "e2", "e3"], "by seq, not input order");
});

// ---- editing details ----

test("amount, type and note changes become corrections with old and new values, and nothing else", () => {
  const result = planBatchEdit({ events: eff(), current: BREAST, next: { type: "breast", amount: 120, unit: "ml", note: "left side" }, nextPumpedAt: null, ctx });
  assert.ok(result.ok);
  if (!result.ok) return;
  assert.deepEqual(result.plan.changes, { amount: { old: 100, new: 120 }, note: { old: null, new: "left side" } });
  assert.deepEqual(result.plan.shifts, []);
  assert.equal(result.plan.impact, null, "details alone don't change use-by or status");
  assert.equal(result.plan.isChanged, true);
  const none = planBatchEdit({ events: eff(), current: BREAST, next: { ...BREAST }, nextPumpedAt: null, ctx });
  assert.ok(none.ok && !none.plan.isChanged, "nothing changed: Save stays disabled");
});

test("breast milk can become formula only if its history allows it (formula is never frozen or thawed)", () => {
  const room = eff([stored("e1", "pumped", "2026-11-20T20:00", 1)]);
  const ok = planBatchEdit({ events: room, current: BREAST, next: { ...BREAST, type: "formula" }, nextPumpedAt: null, ctx });
  assert.ok(ok.ok);
  if (ok.ok) {
    assert.deepEqual(ok.plan.changes.type, { old: "breast", new: "formula" });
    assert.ok(ok.plan.impact?.startsWith("This changes use-by to"), "formula windows are shorter");
  }
  const frozen = eff([stored("e1", "pumped", "2026-11-20T20:00", 1), stored("e2", "moved_freezer", "2026-11-20T20:00", 2)]);
  const blocked = planBatchEdit({ events: frozen, current: BREAST, next: { ...BREAST, type: "formula" }, nextPumpedAt: null, ctx });
  assert.equal(blocked.ok, false);
  assert.match(!blocked.ok ? blocked.message : "", /can't become formula/);
});

// ---- editing the pumped time ----

test("moving the pumped time moves the creation steps with it and recalculates use-by", () => {
  // Pumped 8:00 PM into the fridge (4 days), then warmed at 9:00 PM. Move the pump to 8:30 PM.
  const result = planBatchEdit({ events: eff(), current: BREAST, next: { ...BREAST }, nextPumpedAt: at("2026-11-20T20:30"), ctx });
  assert.ok(result.ok);
  if (!result.ok) return;
  assert.deepEqual(result.plan.shifts.map((s) => s.eventId), ["e1", "e2"], "the pump and the fridge step made at the same moment");
  assert.equal(result.plan.details.loggedAt, iso("2026-11-20T20:30"));
  assert.equal(result.plan.shifts[0].oldAt, iso("2026-11-20T20:00"));
});

test("changing the pumped time can turn a batch Expired, and says so before saving", () => {
  const room = eff([stored("e1", "pumped", "2026-11-20T20:00", 1)]); // room temp: due 12:00 AM (4h)
  const earlier = planBatchEdit({ events: room, current: BREAST, next: { ...BREAST }, nextPumpedAt: at("2026-11-20T16:00"), ctx });
  assert.ok(earlier.ok);
  if (!earlier.ok) return;
  assert.equal(deriveBatch("breast", [{ kind: "pumped", at: at("2026-11-20T16:00") }], OFFSET).discardBy.toISOString(), at("2026-11-20T20:00").toISOString());
  assert.equal(earlier.plan.impact, "This changes use-by to 8:00 PM and the status to Expired");
  const later = planBatchEdit({ events: room, current: BREAST, next: { ...BREAST }, nextPumpedAt: at("2026-11-20T21:00"), ctx });
  assert.ok(later.ok);
  assert.match(later.ok ? later.plan.impact ?? "" : "", /^This changes use-by to (Tomorrow )?1:00 AM$/);
});

test("a pumped time later than a later step is refused, naming that step", () => {
  const result = planBatchEdit({ events: eff(), current: BREAST, next: { ...BREAST }, nextPumpedAt: at("2026-11-20T21:20"), ctx });
  assert.equal(result.ok, false);
  assert.equal(!result.ok && result.message, "Must be before Warmed at 9:00 PM");
});

test("the future is refused for the pumped time, and equal to a later step is fine", () => {
  const future = planBatchEdit({ events: eff(), current: BREAST, next: { ...BREAST }, nextPumpedAt: at("2026-11-20T22:30"), ctx });
  assert.equal(!future.ok && future.message, "Can't be in the future");
  const equal = planBatchEdit({ events: eff(), current: BREAST, next: { ...BREAST }, nextPumpedAt: at("2026-11-20T21:00"), ctx });
  assert.ok(equal.ok, "pumped at the same minute as the warm step");
});

test("a closed batch can be edited but editing never reopens it", () => {
  const closed = eff([...EVENTS, stored("e4", "finished", "2026-11-20T21:10", 4)]);
  const result = planBatchEdit({ events: closed, current: BREAST, next: { ...BREAST, amount: 90 }, nextPumpedAt: at("2026-11-20T19:30"), ctx });
  assert.ok(result.ok);
  if (result.ok) assert.equal(result.plan.batch.status, "finished", "still finished");
});

// ---- editing one step ----

test("a step's time must stay after the step before it and before the step after it", () => {
  const events = eff();
  assert.ok(planStepEdit({ events, eventId: "e3", newAt: at("2026-11-20T21:10"), type: "breast", ctx }).ok);
  const early = planStepEdit({ events, eventId: "e3", newAt: at("2026-11-20T19:00"), type: "breast", ctx });
  assert.equal(!early.ok && early.message, "Must be after Fridge at 8:00 PM");
  const withNext = eff([...EVENTS, stored("e4", "finished", "2026-11-20T21:20", 4)]);
  const late = planStepEdit({ events: withNext, eventId: "e3", newAt: at("2026-11-20T21:25"), type: "breast", ctx });
  assert.equal(!late.ok && late.message, "Must be before Finished at 9:20 PM", "it would put an earlier step after a later one");
  const future = planStepEdit({ events, eventId: "e3", newAt: at("2026-11-20T22:30"), type: "breast", ctx });
  assert.equal(!future.ok && future.message, "Can't be in the future");
  assert.ok(!planStepEdit({ events, eventId: "e1", newAt: at("2026-11-20T19:00"), type: "breast", ctx }).ok, "the pumped time is edited with the batch");
  const fromFeed = planStepEdit({
    events: eff([...EVENTS.slice(0, 2), stored("e3", "leftover", "2026-11-20T21:00", 3, { note: "feed" })]), eventId: "e3",
    newAt: at("2026-11-20T21:10"), type: "breast", ctx,
  });
  assert.equal(!fromFeed.ok && fromFeed.message, FEED_STEP_MESSAGE);
});

test("a step that would pass the milk's expiry is refused", () => {
  const events = eff([stored("e1", "pumped", "2026-11-20T10:00", 1), stored("e2", "finished", "2026-11-20T11:00", 2)]);
  const result = planStepEdit({ events, eventId: "e2", newAt: at("2026-11-20T15:30"), type: "breast", ctx });
  assert.equal(result.ok, false, "room milk pumped at 10:00 expired at 2:00 PM, so a finish at 3:30 PM can't be recorded");
});

// ---- amount, fed, permission, impact ----

test("an amount must be positive and plausible, with a unit; empty means no amount", () => {
  assert.deepEqual(parseAmount("", null), { amount: null, unit: null });
  assert.deepEqual(parseAmount("120", "ml"), { amount: 120, unit: "ml" });
  assert.deepEqual(parseAmount("3,5", "oz"), { amount: 3.5, unit: "oz" });
  assert.throws(() => parseAmount("0", "ml"), /above zero/);
  assert.throws(() => parseAmount("-5", "ml"), /above zero/);
  assert.throws(() => parseAmount("abc", "ml"), /above zero/);
  assert.throws(() => parseAmount("120", null), /Choose ml or oz/);
  assert.throws(() => parseAmount("5000", "ml"), /between 1 and 1000 ml/);
  assert.throws(() => parseAmount("100", "oz"), /between 0\.1 and 35 oz/);
  assert.doesNotThrow(() => parseAmount(String(AMOUNT_LIMITS.ml.max), "ml"));
});

test("the amount can't be reduced below what feeds already took", () => {
  assert.equal(checkAmountAgainstFed(100, 60, "ml"), null);
  assert.equal(checkAmountAgainstFed(60, 60, "ml"), null, "exactly what was fed is fine");
  assert.match(checkAmountAgainstFed(50, 60, "ml") ?? "", /already used 60 ml/);
  assert.equal(checkAmountAgainstFed(null, 60, "ml"), null, "no amount at all is not 'below'");
  const blocked = planBatchEdit({ events: eff(), current: BREAST, next: { ...BREAST, amount: 40 }, nextPumpedAt: null, ctx, fedAmount: 60 });
  assert.equal(blocked.ok, false);
});

test("only family members may edit", () => {
  assert.equal(canEditMilk({ isMember: true }), true);
  assert.equal(canEditMilk({ isMember: false }), false);
});

test("the status-change confirm text names the new use-by and status, or says nothing when neither changes", () => {
  const a = deriveBatch("breast", [{ kind: "pumped", at: at("2026-11-20T20:00") }], OFFSET);
  const expired = deriveBatch("breast", [{ kind: "pumped", at: at("2026-11-20T10:00") }], OFFSET);
  assert.equal(describeImpact(a, expired, ctx), "This changes use-by to 2:00 PM and the status to Expired");
  assert.equal(describeImpact(a, a, ctx), null);
  assert.equal(describeImpact(null, a, ctx), null);
});

// ---- the database ----

const read = (path: string) => readFileSync(path, "utf8");
const migration = () => {
  const file = readdirSync("supabase/migrations").find((name) => name.endsWith("_milk_corrections.sql"));
  assert.ok(file, "the corrections migration exists");
  return read(`supabase/migrations/${file}`);
};

test("the migration keeps history append-only: corrections are only read by members and written by the function", () => {
  const sql = migration();
  assert.equal(sql.includes("/*"), false, "-- comments only");
  assert.match(sql, /create table if not exists milk_corrections/);
  assert.match(sql, /revoke all on milk_corrections from anon, authenticated/);
  assert.match(sql, /grant select on milk_corrections to authenticated/);
  assert.doesNotMatch(sql, /grant (insert|update|delete)[^;]*milk_corrections/);
  assert.match(sql, /milk_corrections_select on milk_corrections for select using \(is_member\(baby_id\)\)/);
  // The only change ever made to an existing event row is the existing Undo marker (voided_at); times are never rewritten.
  assert.doesNotMatch(sql, /update milk_events set (at|kind)\b/);
  assert.match(sql, /create or replace function milk_apply_edit/);
  assert.match(sql, /security definer/);
  assert.match(sql, /not is_member\(v_baby\)/, "family members only");
  assert.match(sql, /raise exception 'milk_step_before_previous'/);
  assert.match(sql, /raise exception 'milk_step_in_future'/);
  assert.match(sql, /milk_write_cache\(p_milk, p_cache\)/, "the cache is rewritten in the same transaction");
  assert.match(sql, /milk_link_summary/, "linked feed rows follow a type change");
  assert.match(sql, /quick_logs_milk_amount_check/, "plausible amounts in the database too");
});

// ---- the UI and readers ----

test("Edit lives inside the milk details sheet, not on rows or the Milk watch card; saving is a write behind a disabled-until-changed button", () => {
  const sheet = read("components/MilkTrace.tsx");
  assert.match(sheet, /<Icon name="edit" size=\{16\} \/>Edit batch<\/button>/);
  assert.match(sheet, /Edit time/);
  assert.match(read("components/MilkTimeline.tsx"), /Edited\{openWas/, "the Edited marker with the old time on tap");
  for (const file of ["app/(app)/QuickLogRow.tsx", "app/(app)/MilkWatchCard.tsx", "components/MilkWatchItem.tsx"]) {
    assert.doesNotMatch(read(file), />\s*Edit\s*</, `${file} has no Edit button`);
  }
  const dialog = read("components/MilkEditDialog.tsx");
  assert.match(dialog, /useGuardedAction\("save"\)/, "the busy message is Saving...");
  assert.match(dialog, /const isReady = outcome !== null && outcome\.ok && outcome\.plan\.isChanged/, "Save waits for a change");
  assert.match(dialog, /impact && !isConfirming/, "a status change needs a confirm");
  assert.match(read("components/MilkStepEdit.tsx"), /useGuardedAction\("save"\)/);
});

test("every reader lays the corrections over the events, so Today, rows, Milk watch, analytics and feeds agree", () => {
  for (const file of ["app/(app)/QuickLogCard.tsx", "app/(app)/quick/page.tsx", "app/(app)/MilkWatchCard.tsx", "app/(app)/analytics/tabs.tsx", "lib/feed-milk-server.ts"]) {
    const text = read(file);
    assert.match(text, /effectiveEvents|withEffectiveTrace/, `${file} applies corrections`);
  }
  const actions = read("app/(app)/milkEditActions.ts");
  assert.match(actions, /milk_apply_edit/);
  assert.match(actions, /p_expected_corrections/, "refuses when someone else edited meanwhile");
  assert.doesNotMatch(actions, /from\("milk_events"\)\.(update|delete)/, "past events are never rewritten");
});

test("batch-level corrections read as 'Amount: 100 → 120'", () => {
  assert.deepEqual(describeCorrection({ target_event_id: null, changes: { amount: { old: 100, new: 120 }, note: { old: null, new: "left side" } } }),
    ["Amount: 100 → 120", "Note: none → left side"]);
});
