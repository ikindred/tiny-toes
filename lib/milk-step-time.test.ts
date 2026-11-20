import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  checkEditedStep, clockFromLocal, confirmStepText, isSameMinute, localRangeError, normalizeStepTime, stepRange, validateStepTime,
} from "./milk-step-time.ts";
import { toLocalInputValue } from "./milk.ts";

const TZ = "Asia/Manila";
const at = (local: string, seconds = "00") => new Date(`${local}:${seconds}+08:00`);
const NOW = at("2026-11-20T21:30");
const ev = (kind: "pumped" | "moved_fridge" | "warmed" | "finished", local: string) => ({ kind, at: at(local) });

// ---- the allowed range ----

test("the range runs from the previous step's time to now", () => {
  const events = [ev("pumped", "2026-11-20T20:00"), ev("moved_fridge", "2026-11-20T21:00")];
  const range = stepRange(events, NOW);
  assert.deepEqual([range.min?.toISOString(), range.max.toISOString()], [events[1].at.toISOString(), NOW.toISOString()]);
  assert.equal(stepRange([], NOW).min, null, "the first step has no minimum");
  assert.equal(stepRange([events[1], events[0]], NOW).min?.toISOString(), events[1].at.toISOString(), "by time, not list order");
});

test("a step can't be earlier than the one before it: pumped 8:00 PM, fridge below 8:00 PM is refused", () => {
  const previous = { kind: "pumped" as const, at: at("2026-11-20T20:00") };
  const early = validateStepTime({ at: at("2026-11-20T19:59"), previous, now: NOW, timeZone: TZ });
  assert.deepEqual(early, { ok: false, problem: "before_previous", message: "Must be after Pumped at 8:00 PM" });
  assert.equal(validateStepTime({ at: at("2026-11-20T20:01"), previous, now: NOW, timeZone: TZ }).ok, true);
  const afterFridge = validateStepTime({ at: at("2026-11-20T20:30"), previous: { kind: "moved_fridge", at: at("2026-11-20T21:00") }, now: NOW, timeZone: TZ });
  assert.equal(!afterFridge.ok && afterFridge.message, "Must be after Fridge at 9:00 PM");
  assert.match(!early.ok ? early.message : "", /^Must be after/);
  const formula = validateStepTime({ at: at("2026-11-20T19:00"), previous: { kind: "pumped", at: at("2026-11-20T20:00"), type: "formula" }, now: NOW, timeZone: TZ });
  assert.equal(!formula.ok && formula.message, "Must be after Prepared at 8:00 PM");
});

test("a time equal to the previous step is accepted, and so is the same minute with fewer seconds", () => {
  const previous = { kind: "pumped" as const, at: at("2026-11-20T20:00") };
  assert.equal(validateStepTime({ at: at("2026-11-20T20:00"), previous, now: NOW, timeZone: TZ }).ok, true, "equal");
  const withSeconds = { kind: "pumped" as const, at: at("2026-11-20T20:00", "40") };
  assert.equal(validateStepTime({ at: at("2026-11-20T20:00"), previous: withSeconds, now: NOW, timeZone: TZ }).ok, true, "20:00 picked after a step at 20:00:40");
  assert.equal(normalizeStepTime(at("2026-11-20T20:00"), withSeconds).toISOString(), withSeconds.at.toISOString(), "moved to the exact time");
  assert.equal(normalizeStepTime(at("2026-11-20T20:05"), withSeconds).toISOString(), at("2026-11-20T20:05").toISOString(), "a later pick is untouched");
  assert.equal(normalizeStepTime(at("2026-11-20T19:59"), withSeconds).toISOString(), at("2026-11-20T19:59").toISOString(), "an earlier minute is left to be refused");
  assert.equal(normalizeStepTime(at("2026-11-20T20:00"), null).toISOString(), at("2026-11-20T20:00").toISOString());
});

test("the future is refused, with one minute of clock skew tolerated", () => {
  assert.deepEqual(validateStepTime({ at: at("2026-11-20T21:40"), previous: null, now: NOW, timeZone: TZ }), { ok: false, problem: "future", message: "Can't be in the future" });
  assert.equal(validateStepTime({ at: at("2026-11-20T21:31"), previous: null, now: NOW, timeZone: TZ }).ok, true, "exactly one minute ahead");
  assert.equal(validateStepTime({ at: at("2026-11-20T21:31", "01"), previous: null, now: NOW, timeZone: TZ }).ok, false, "a second more");
  assert.equal(validateStepTime({ at: NOW, previous: null, now: NOW, timeZone: TZ }).ok, true);
});

test("editing an earlier step is checked against both its neighbours so the order holds", () => {
  const events = [ev("pumped", "2026-11-20T20:00"), ev("moved_fridge", "2026-11-20T20:30"), ev("warmed", "2026-11-20T21:00")];
  const ctx = { now: NOW, timeZone: TZ };
  assert.equal(checkEditedStep(events, 1, at("2026-11-20T20:45"), ctx).ok, true, "between its neighbours");
  const tooEarly = checkEditedStep(events, 1, at("2026-11-20T19:00"), ctx);
  assert.equal(!tooEarly.ok && tooEarly.message, "Must be after Pumped at 8:00 PM");
  const afterNext = checkEditedStep(events, 1, at("2026-11-20T21:10"), ctx);
  assert.equal(!afterNext.ok && afterNext.message, "Must be before Warmed at 9:00 PM", "would put it after a later step");
  assert.equal(checkEditedStep(events, 2, at("2026-11-20T21:10"), ctx).ok, true, "the last step has no later neighbour");
  assert.equal(checkEditedStep(events, 0, at("2026-11-20T19:00"), ctx).ok, true, "the first step has no earlier one");
  assert.equal(checkEditedStep(events, 0, at("2026-11-20T20:45"), ctx).ok, false, "but may not pass the second");
});

// ---- the picker ----

test("the inline error says why: in the future, or after which step", () => {
  const range = { min: { local: "2026-11-20T21:00", label: "Fridge" }, maxLocal: "2026-11-20T21:30" };
  assert.equal(localRangeError("2026-11-20T21:15", range), null);
  assert.equal(localRangeError("2026-11-20T21:00", range), null, "equal to the previous step");
  assert.equal(localRangeError("2026-11-20T21:30", range), null, "the current minute");
  assert.equal(localRangeError("2026-11-20T21:31", range), "Can't be in the future");
  assert.equal(localRangeError("2026-11-20T20:59", range), "Must be after Fridge at 9:00 PM");
  assert.equal(localRangeError("", range), null, "nothing typed yet");
  assert.equal(localRangeError("2026-11-19T23:59", { min: null, maxLocal: "2026-11-20T00:05" }), null);
  assert.equal(localRangeError("2026-11-20T00:06", { min: null, maxLocal: "2026-11-20T00:05" }), "Can't be in the future");
});

test("datetime-local values are Asia/Manila wall-clock times, correct around midnight", () => {
  assert.equal(toLocalInputValue(new Date("2026-11-19T15:59:00Z"), TZ), "2026-11-19T23:59");
  assert.equal(toLocalInputValue(new Date("2026-11-19T16:00:00Z"), TZ), "2026-11-20T00:00");
  assert.equal(toLocalInputValue(new Date("2026-11-19T16:00:59Z"), TZ), "2026-11-20T00:00", "seconds are truncated");
  // A step at 11:58 PM then one at 12:02 AM the next day are in order, and the minimum shows the earlier day.
  const range = { min: { local: toLocalInputValue(at("2026-11-19T23:58"), TZ), label: "Fridge" }, maxLocal: toLocalInputValue(at("2026-11-20T00:10"), TZ) };
  assert.equal(localRangeError("2026-11-20T00:02", range), null);
  assert.equal(localRangeError("2026-11-19T23:57", range), "Must be after Fridge at 11:58 PM");
  assert.equal(clockFromLocal("2026-11-20T00:00"), "12:00 AM");
  assert.equal(clockFromLocal("2026-11-20T12:05"), "12:05 PM");
  assert.equal(clockFromLocal("2026-11-20T21:00"), "9:00 PM");
});

test("the confirm line names the step and the chosen time; an untouched time is the current minute", () => {
  assert.equal(confirmStepText("moved_freezer", "2026-11-20T21:00"), "Freeze at 9:00 PM?");
  assert.equal(confirmStepText("moved_fridge", "2026-11-20T08:05"), "Move to fridge at 8:05 AM?");
  assert.equal(confirmStepText("discarded", "2026-11-20T00:00"), "Discarded at 12:00 AM?");
  assert.equal(isSameMinute("2026-11-20T21:30", "2026-11-20T21:30"), true);
  assert.equal(isSameMinute("2026-11-20T21:29", "2026-11-20T21:30"), false);
});

// ---- wiring: UI, server and database all enforce the same rules ----

const read = (path: string) => readFileSync(path, "utf8");

test("the Milk watch time field says what it does, resets after a step, and asks before saving a picked time", () => {
  const card = read("components/MilkActions.tsx");
  assert.match(card, />When did this happen\?</);
  assert.match(card, /Pick the time first, then tap what happened\./);
  assert.doesNotMatch(card, /The next step happened at/);
  assert.match(card, />Now<\/button>/, "a Now button");
  assert.match(card, /confirmFor\(\{ kind: pendingKind, isTimeEdited, hasTimeLeft, local: customAt \}\)/, "the one-line confirm");
  assert.match(read("components/ImpactConfirm.tsx"), /Confirm<\/button>[\s\S]*Cancel<\/button>/);
  assert.match(card, /if \(isRequired\) \{ setPendingKind\(kind\); return; \}/, "an untouched time acts immediately");
  assert.match(card, /disabled=\{isBusy \|\| timeError !== null\}/, "chips are off while the time is invalid");
  assert.match(card, /min=\{minStep\?\.local\} max=\{nowLocal \|\| undefined\}/, "min and max on the picker");
  assert.match(card, /if \(await run\(\(\) => addMilkEvent\(formData\)\)\) resetTime\(\)/, "reset after the step is saved");
});

test("the server checks every milk time with the same rules before it writes", () => {
  const actions = read("app/(app)/actions.ts");
  assert.match(actions, /normalizeStepTime\(s\(f, "at"\)/);
  assert.match(actions, /const check = validateStepTime\(\{ at, previous, now, timeZone: TZ \}\);\s*if \(!check\.ok\) throw new Error\(check\.message\)/);
  assert.match(actions, /validateStepTime\(\{ at: loggedAt, previous: null/, "the pumped time of a new batch");
  const feed = read("lib/feed-milk-server.ts");
  assert.match(feed, /checkedFeedAt\(/);
  assert.match(feed, /milk_step_before_previous/);
  assert.match(feed, /p_feed_at: finalFeedAt\.toISOString\(\)/, "the corrected time is what is saved");
});

test("the database refuses out-of-order and future steps in every function that writes milk events", () => {
  const sql = read("supabase/migrations/20261120130559_milk_step_time_order.sql");
  assert.equal(sql.includes("/*"), false, "-- comments only");
  for (const fn of ["milk_create_batch", "milk_append_event", "feed_apply_milk"]) assert.match(sql, new RegExp(`create or replace function ${fn}\\(`));
  assert.ok((sql.match(/raise exception 'milk_step_before_previous'/g) ?? []).length >= 3);
  assert.ok((sql.match(/raise exception 'milk_step_in_future'/g) ?? []).length >= 3);
  assert.match(sql, /date_trunc\('minute', p_at\) < date_trunc\('minute', v_last_at\)/, "equal is fine, compared to the minute");
  assert.match(sql, /now\(\) \+ interval '1 minute'/, "a minute of skew");
  assert.doesNotMatch(sql, /\bupdate milk_events\b|\bdelete from milk_events\b/, "stored events are never rewritten or validated");
});
