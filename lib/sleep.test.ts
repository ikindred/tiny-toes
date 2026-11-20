import { test } from "node:test";
import assert from "node:assert/strict";
import {
  NIGHT_END_HOUR, NIGHT_START_HOUR, STILL_SLEEPING_MS, classifySleep, dailySleepTotals, formatSleepDuration,
  isStillSleepingPrompt, localInputToDate, planEditSleep, planStartSleep, planWakeUp, sleepDbMessage, sleepMinutesInRange,
  sleepStats, validateSleepSession, type SleepRowWithId,
} from "./sleep.ts";

const OFFSET = "+08:00";
const TZ = "Asia/Manila";
const MIN = 60_000;
const HOUR = 60 * MIN;
const NOW = new Date("2026-11-20T04:00:00.000Z"); // 12:00 PM Fri Nov 20, Manila
const d = (iso: string) => new Date(iso);
const row = (id: string, started: string, ended: string | null): SleepRowWithId => ({ id, started_at: started, ended_at: ended });

// ---- Night or nap ----

test("night starts at 19:00 and ends before 05:00 Manila time, with exact boundaries", () => {
  const at = (utc: string) => classifySleep(d(utc), TZ);
  assert.equal(at("2026-11-19T10:59:00.000Z"), "nap", "18:59");
  assert.equal(at("2026-11-19T11:00:00.000Z"), "night", "19:00");
  assert.equal(at("2026-11-19T16:00:00.000Z"), "night", "midnight");
  assert.equal(at("2026-11-19T20:59:00.000Z"), "night", "04:59");
  assert.equal(at("2026-11-19T21:00:00.000Z"), "nap", "05:00");
  assert.equal(at("2026-11-20T04:00:00.000Z"), "nap", "noon");
});

test("the two night hours live in one place", () => {
  assert.deepEqual([NIGHT_START_HOUR, NIGHT_END_HOUR], [19, 5]);
});

// ---- minutes in a range: clipping, midnight, open sessions ----

test("a session is clipped to the range", () => {
  const s = [{ started_at: "2026-11-20T00:00:00.000Z", ended_at: "2026-11-20T03:00:00.000Z" }];
  assert.equal(sleepMinutesInRange(s, d("2026-11-20T01:00:00.000Z"), d("2026-11-20T02:00:00.000Z"), NOW), 60);
  assert.equal(sleepMinutesInRange(s, d("2026-11-19T00:00:00.000Z"), d("2026-11-21T00:00:00.000Z"), NOW), 180);
  assert.equal(sleepMinutesInRange(s, d("2026-11-20T03:00:00.000Z"), d("2026-11-20T05:00:00.000Z"), NOW), 0, "range starts as it ends");
  assert.equal(sleepMinutesInRange(s, d("2026-11-21T00:00:00.000Z"), d("2026-11-22T00:00:00.000Z"), NOW), 0);
});

test("a session crossing Manila midnight is split between the two days", () => {
  // 11:00 PM Nov 19 to 6:00 AM Nov 20 Manila; Manila midnight is 16:00Z
  const night = [{ started_at: "2026-11-19T15:00:00.000Z", ended_at: "2026-11-19T22:00:00.000Z" }];
  const totals = dailySleepTotals(night, ["2026-11-19", "2026-11-20"], OFFSET, NOW);
  assert.deepEqual(totals, [{ day: "2026-11-19", minutes: 60 }, { day: "2026-11-20", minutes: 360 }]);
  assert.equal(totals[0].minutes + totals[1].minutes, 7 * 60, "nothing lost or double counted");
});

test("Manila day boundaries are fixed (no daylight saving): midnight is exactly 16:00Z every day", () => {
  const session = [{ started_at: "2026-11-19T16:00:00.000Z", ended_at: "2026-11-19T17:00:00.000Z" }];
  assert.deepEqual(dailySleepTotals(session, ["2026-11-19", "2026-11-20"], OFFSET, NOW).map((t) => t.minutes), [0, 60]);
  for (const day of ["2026-03-08", "2026-03-29", "2026-10-25", "2026-11-01"]) {
    const start = new Date(`${day}T00:00:00${OFFSET}`);
    const wholeDay = [{ started_at: start.toISOString(), ended_at: new Date(start.getTime() + 24 * HOUR).toISOString() }];
    assert.equal(dailySleepTotals(wholeDay, [day], OFFSET, new Date(start.getTime() + 2 * 24 * HOUR))[0].minutes, 24 * 60, day);
  }
});

test("an open session counts up to now, and never past the end of the range", () => {
  const open = [{ started_at: "2026-11-20T01:00:00.000Z", ended_at: null }]; // 3 hours before NOW
  assert.equal(sleepMinutesInRange(open, d("2026-11-19T16:00:00.000Z"), d("2026-11-20T16:00:00.000Z"), NOW), 180);
  assert.equal(sleepMinutesInRange(open, d("2026-11-19T16:00:00.000Z"), d("2026-11-20T02:00:00.000Z"), NOW), 60, "range ends first");
  assert.equal(sleepMinutesInRange(open, d("2026-11-20T04:00:00.000Z"), d("2026-11-20T08:00:00.000Z"), NOW), 0, "range is after now");
  const slept = [{ started_at: "2026-11-19T15:00:00.000Z", ended_at: null }]; // open since 11 PM yesterday Manila
  assert.deepEqual(dailySleepTotals(slept, ["2026-11-19", "2026-11-20"], OFFSET, NOW).map((t) => t.minutes), [60, 12 * 60]);
});

// ---- stats ----

test("sleepStats: total, average per day, longest stretch, nap and night counts", () => {
  const sessions = [
    { started_at: "2026-11-19T13:00:00.000Z", ended_at: "2026-11-19T22:00:00.000Z" }, // 9 PM to 6 AM: 9h night
    { started_at: "2026-11-20T01:00:00.000Z", ended_at: "2026-11-20T03:00:00.000Z" }, // 9 AM to 11 AM: 2h nap
  ];
  const range = { start: d("2026-11-18T16:00:00.000Z"), end: d("2026-11-20T16:00:00.000Z") }; // Nov 19 and 20, Manila
  const stats = sleepStats(sessions, range, NOW, TZ);
  assert.deepEqual(stats, { totalMinutes: 660, averageMinutesPerDay: 330, longestMinutes: 540, napCount: 1, nightCount: 1 });
});

test("sleepStats clips to the range, counts by start time, and handles empty and open sessions", () => {
  const nightFromYesterday = [{ started_at: "2026-11-19T13:00:00.000Z", ended_at: "2026-11-19T22:00:00.000Z" }];
  const today = { start: d("2026-11-19T16:00:00.000Z"), end: d("2026-11-20T16:00:00.000Z") };
  const stats = sleepStats(nightFromYesterday, today, NOW, TZ);
  assert.equal(stats.totalMinutes, 360, "only the part after midnight");
  assert.equal(stats.longestMinutes, 360);
  assert.equal(stats.nightCount, 0, "it started the day before");
  assert.deepEqual(sleepStats([], today, NOW, TZ), { totalMinutes: 0, averageMinutesPerDay: 0, longestMinutes: 0, napCount: 0, nightCount: 0 });
  const open = sleepStats([{ started_at: "2026-11-20T01:00:00.000Z", ended_at: null }], today, NOW, TZ);
  assert.equal(open.totalMinutes, 180);
  assert.equal(open.napCount, 1);
});

// ---- the 16 hour rule ----

test("a session open for more than 16 hours prompts 'Still sleeping?'; exactly 16 hours and closed ones don't", () => {
  const openSince = (ms: number) => ({ started_at: new Date(NOW.getTime() - ms).toISOString(), ended_at: null });
  assert.equal(STILL_SLEEPING_MS, 16 * HOUR);
  assert.equal(isStillSleepingPrompt(openSince(16 * HOUR - 1), NOW), false);
  assert.equal(isStillSleepingPrompt(openSince(16 * HOUR), NOW), false);
  assert.equal(isStillSleepingPrompt(openSince(16 * HOUR + 1), NOW), true);
  assert.equal(isStillSleepingPrompt({ started_at: openSince(20 * HOUR).started_at, ended_at: NOW.toISOString() }, NOW), false);
});

test("durations read as 45m and 1h 20m", () => {
  assert.equal(formatSleepDuration(45 * MIN), "45m");
  assert.equal(formatSleepDuration(80 * MIN), "1h 20m");
  assert.equal(formatSleepDuration(59 * MIN + 59_999), "59m");
  assert.equal(formatSleepDuration(-5), "0m");
});

// ---- validation ----

const at = (offsetMin: number) => new Date(NOW.getTime() + offsetMin * MIN);

test("the end must be after the start", () => {
  assert.throws(() => validateSleepSession({ startedAt: at(-60), endedAt: at(-60), others: [], now: NOW }), /after the start/);
  assert.throws(() => validateSleepSession({ startedAt: at(-60), endedAt: at(-90), others: [], now: NOW }), /after the start/);
  assert.doesNotThrow(() => validateSleepSession({ startedAt: at(-60), endedAt: at(-59), others: [], now: NOW }));
});

test("neither time may be in the future, beyond one minute of clock skew", () => {
  assert.throws(() => validateSleepSession({ startedAt: at(5), endedAt: null, others: [], now: NOW }), /in the future/);
  assert.throws(() => validateSleepSession({ startedAt: at(-60), endedAt: at(5), others: [], now: NOW }), /in the future/);
  assert.doesNotThrow(() => validateSleepSession({ startedAt: new Date(NOW.getTime() + 30_000), endedAt: null, others: [], now: NOW }));
  assert.throws(() => validateSleepSession({ startedAt: new Date("nope"), endedAt: null, others: [], now: NOW }), /valid date/);
});

test("sessions for the same baby cannot overlap, but may touch", () => {
  const others = [row("a", at(-300).toISOString(), at(-240).toISOString())];
  const make = (start: number, end: number | null) => validateSleepSession({ startedAt: at(start), endedAt: end === null ? null : at(end), others, now: NOW });
  assert.throws(() => make(-270, -200), /overlaps/, "starts inside");
  assert.throws(() => make(-320, -260), /overlaps/, "ends inside");
  assert.throws(() => make(-350, -200), /overlaps/, "contains it");
  assert.throws(() => make(-280, -250), /overlaps/, "inside it");
  assert.doesNotThrow(() => make(-240, -200), "starts exactly when the other ended");
  assert.doesNotThrow(() => make(-360, -300), "ends exactly when the other started");
  assert.doesNotThrow(() => make(-120, null), "an open session after it is fine");
});

test("only one open session at a time, and an open session runs to infinity", () => {
  const open = [row("o", at(-120).toISOString(), null)];
  assert.throws(() => validateSleepSession({ startedAt: at(-30), endedAt: null, others: open, now: NOW }), /already marked as sleeping/);
  assert.throws(() => validateSleepSession({ startedAt: at(-30), endedAt: at(-10), others: open, now: NOW }), /overlaps/);
  assert.doesNotThrow(() => validateSleepSession({ startedAt: at(-300), endedAt: at(-120), others: open, now: NOW }), "ends as the open one starts");
  const later = [row("c", at(-60).toISOString(), at(-30).toISOString())];
  assert.throws(() => validateSleepSession({ startedAt: at(-200), endedAt: null, others: later, now: NOW }), /overlaps/, "an open start before a later session");
});

test("editing a session ignores itself", () => {
  const me = row("me", at(-120).toISOString(), at(-60).toISOString());
  assert.doesNotThrow(() => validateSleepSession({ startedAt: at(-130), endedAt: at(-50), others: [me], now: NOW, ignoreId: "me" }));
  assert.throws(() => validateSleepSession({ startedAt: at(-130), endedAt: at(-50), others: [me], now: NOW }), /overlaps/);
});

// ---- what the server actions run (plan functions) ----

test("start sleep: defaults to now, takes an earlier time, rejects a future or overlapping start", () => {
  assert.equal(planStartSleep(NOW, null, []).getTime(), NOW.getTime());
  assert.equal(planStartSleep(NOW, at(-45), []).getTime(), at(-45).getTime());
  assert.throws(() => planStartSleep(NOW, at(10), []), /in the future/);
  assert.throws(() => planStartSleep(NOW, null, [row("o", at(-30).toISOString(), null)]), /already marked as sleeping/);
  assert.throws(() => planStartSleep(NOW, at(-30), [row("p", at(-60).toISOString(), at(-10).toISOString())]), /overlaps/);
});

test("wake up: defaults to now, takes an earlier time, and needs an open session", () => {
  const open = row("o", at(-80).toISOString(), null);
  assert.equal(planWakeUp(open, NOW, null, [open]).getTime(), NOW.getTime());
  assert.equal(planWakeUp(open, NOW, at(-20), [open]).getTime(), at(-20).getTime());
  assert.throws(() => planWakeUp(open, NOW, at(-80), [open]), /after the start/, "same as the start");
  assert.throws(() => planWakeUp(open, NOW, at(-90), [open]), /after the start/);
  assert.throws(() => planWakeUp(open, NOW, at(5), [open]), /in the future/);
  assert.throws(() => planWakeUp(row("c", at(-80).toISOString(), at(-20).toISOString()), NOW, null, []), /already ended/);
  assert.throws(() => planWakeUp(open, NOW, null, [open, row("n", at(-40).toISOString(), at(-30).toISOString())]), /overlaps/);
});

test("edit sleep: new times are validated against the others but not against itself", () => {
  const others = [row("a", at(-300).toISOString(), at(-240).toISOString()), row("me", at(-120).toISOString(), at(-60).toISOString())];
  assert.deepEqual(planEditSleep("me", at(-130), at(-50), NOW, others), { startedAt: at(-130), endedAt: at(-50) });
  assert.deepEqual(planEditSleep("me", at(-130), null, NOW, others), { startedAt: at(-130), endedAt: null }, "back to sleeping");
  assert.throws(() => planEditSleep("me", at(-250), at(-50), NOW, others), /overlaps/);
  assert.throws(() => planEditSleep("me", at(-50), at(-60), NOW, others), /after the start/);
  assert.throws(() => planEditSleep("me", at(-130), at(20), NOW, others), /in the future/);
});

test("datetime-local input is read as Manila wall-clock time", () => {
  assert.equal(localInputToDate("2026-11-19T21:10", OFFSET).toISOString(), "2026-11-19T13:10:00.000Z");
  for (const bad of [null, "", "2026-11-19", "2026-11-19 21:10", "2026-13-40T99:99"]) assert.throws(() => localInputToDate(bad, OFFSET), /valid date/, String(bad));
});

test("database errors become clear messages", () => {
  assert.match(sleepDbMessage({ code: "23P01" }), /overlaps/);
  assert.match(sleepDbMessage({ code: "23505" }), /already marked as sleeping/);
  assert.match(sleepDbMessage({ message: "sleep_in_future" }), /in the future/);
  assert.match(sleepDbMessage({ code: "23514" }), /after the start/);
  assert.match(sleepDbMessage({ message: "permission denied for table x" }), /Couldn't save/);
});
