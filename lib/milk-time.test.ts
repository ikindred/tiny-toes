import { test } from "node:test";
import assert from "node:assert/strict";
import { FUTURE_SKEW_MS, assertNotFuture, discardByLabel, formatTimeLeft, previousDay, resolveLoggedAtInput } from "./milk-time.ts";
import { computeDiscardBy } from "./milk.ts";

const MIN = 60_000;
const HOUR = 60 * MIN;
const TZ = "Asia/Manila";
const NOW = new Date("2026-11-19T16:59:00.000Z"); // Fri Nov 20, 00:59 in Manila
const NOW_LOCAL = "2026-11-20T01:00"; // now + the 1-minute skew, as a datetime-local value

// ---- a later-than-now time of day means the most recent past occurrence ----

test("a time later than now, with the same date, resolves to yesterday (the reported bug)", () => {
  assert.equal(resolveLoggedAtInput("2026-11-20T00:59", "2026-11-20T23:15", NOW_LOCAL), "2026-11-19T23:15");
});

test("a time that has already passed today is left alone", () => {
  assert.equal(resolveLoggedAtInput("2026-11-20T00:59", "2026-11-20T00:30", NOW_LOCAL), "2026-11-20T00:30");
  assert.equal(resolveLoggedAtInput("2026-11-20T00:59", "2026-11-20T01:00", NOW_LOCAL), "2026-11-20T01:00", "exactly now");
  assert.equal(resolveLoggedAtInput("2026-11-19T23:15", "2026-11-19T22:00", NOW_LOCAL), "2026-11-19T22:00", "already rolled back");
});

test("the day before respects month and year boundaries", () => {
  assert.equal(resolveLoggedAtInput("2026-12-01T00:59", "2026-12-01T23:15", "2026-12-01T01:00"), "2026-11-30T23:15");
  assert.equal(resolveLoggedAtInput("2027-01-01T00:59", "2027-01-01T23:15", "2027-01-01T01:00"), "2026-12-31T23:15");
  assert.equal(previousDay("2028-03-01"), "2028-02-29");
});

test("an explicitly changed date is kept as typed (the server rejects it if it is in the future)", () => {
  assert.equal(resolveLoggedAtInput("2026-11-20T00:59", "2026-11-21T10:00", NOW_LOCAL), "2026-11-21T10:00");
  assert.equal(resolveLoggedAtInput("2026-11-20T00:59", "2026-11-18T23:15", NOW_LOCAL), "2026-11-18T23:15");
});

// ---- the server never trusts a future time ----

test("a future time is rejected beyond one minute of clock skew, and a past time is fine", () => {
  const at = (offsetMs: number) => new Date(NOW.getTime() + offsetMs);
  assert.doesNotThrow(() => assertNotFuture(at(-HOUR), NOW));
  assert.doesNotThrow(() => assertNotFuture(at(0), NOW));
  assert.doesNotThrow(() => assertNotFuture(at(30_000), NOW));
  assert.doesNotThrow(() => assertNotFuture(at(FUTURE_SKEW_MS), NOW), "exactly the allowed skew");
  assert.throws(() => assertNotFuture(at(FUTURE_SKEW_MS + 1), NOW), /in the future/);
  assert.throws(() => assertNotFuture(new Date("2026-11-20T15:15:00.000Z"), NOW), /in the future/, "11:15 PM tonight, 22h ahead");
});

// ---- one countdown format ----

test("countdown boundaries: minutes under 1h, hours and minutes under 24h, days from 24h, then Expired", () => {
  assert.equal(formatTimeLeft(45 * MIN), "45m left");
  assert.equal(formatTimeLeft(59 * MIN), "59m left");
  assert.equal(formatTimeLeft(HOUR), "1h 0m left");
  assert.equal(formatTimeLeft(2 * HOUR + 16 * MIN), "2h 16m left");
  assert.equal(formatTimeLeft(23 * HOUR + 59 * MIN), "23h 59m left");
  assert.equal(formatTimeLeft(24 * HOUR), "1d 0h left");
  assert.equal(formatTimeLeft(26 * HOUR + 16 * MIN), "1d 2h left");
  assert.equal(formatTimeLeft(0), "Expired");
  assert.equal(formatTimeLeft(-5 * MIN), "Expired");
});

test("a 'd' never appears below 24 hours", () => {
  for (let minutes = 1; minutes < 24 * 60; minutes++) {
    assert.ok(!formatTimeLeft(minutes * MIN).includes("d"), `${minutes} minutes`);
  }
});

// ---- the discard-by label ----

test("discard-by label: time only today, Tomorrow when tomorrow, weekday otherwise", () => {
  const at = (iso: string) => discardByLabel(new Date(iso), NOW, TZ);
  assert.equal(at("2026-11-19T19:15:00.000Z"), "3:15 AM", "Fri 3:15 AM, today");
  assert.equal(at("2026-11-20T19:15:00.000Z"), "Tomorrow 3:15 AM", "Sat 3:15 AM");
  assert.equal(at("2026-11-22T19:15:00.000Z"), "Mon 3:15 AM");
  assert.equal(at("2026-11-19T15:15:00.000Z"), "Thu 11:15 PM", "an earlier day is never called today");
});

test("discard-by label uses the Manila calendar day at the midnight boundary", () => {
  const lateFriday = new Date("2026-11-20T15:50:00.000Z"); // Fri 11:50 PM Manila
  assert.equal(discardByLabel(new Date("2026-11-20T15:59:00.000Z"), lateFriday, TZ), "11:59 PM");
  assert.equal(discardByLabel(new Date("2026-11-20T16:00:00.000Z"), lateFriday, TZ), "Tomorrow 12:00 AM");
});

test("the reported case: pumped Thu 11:15 PM discards Fri 3:15 AM with 2h 16m left", () => {
  const pumped = new Date("2026-11-19T15:15:00.000Z"); // Thu 11:15 PM Manila
  const discardBy = computeDiscardBy({ type: "breast", state: "fresh", location: "room", clockStart: pumped });
  assert.equal(discardBy.toISOString(), "2026-11-19T19:15:00.000Z");
  assert.equal(formatTimeLeft(discardBy.getTime() - NOW.getTime()), "2h 16m left");
  assert.equal(discardByLabel(discardBy, NOW, TZ), "3:15 AM");
});
