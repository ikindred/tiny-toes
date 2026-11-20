import { test } from "node:test";
import assert from "node:assert/strict";
import {
  buildRange, feedingStats, formatAverage, formatMinutes, formatPercent, milkStats, overviewStats, parseRange, parseTab,
  sleepTab,
} from "./analytics.ts";

const ZONE = { timeZone: "Asia/Manila", utcOffset: "+08:00" };
const NOW = new Date("2026-11-20T04:00:00.000Z"); // 12:00 PM Nov 20, Manila

const range7 = buildRange("7d", NOW, ZONE);
const rangeToday = buildRange("today", NOW, ZONE);
const log = (kind: string, logged_at: string, extra: object = {}) => ({ kind, logged_at, ...extra });

test("ranges are whole Manila days ending today, with exact boundaries", () => {
  assert.deepEqual(rangeToday.days, ["2026-11-20"]);
  assert.equal(rangeToday.start.toISOString(), "2026-11-19T16:00:00.000Z");
  assert.equal(rangeToday.end.toISOString(), "2026-11-20T16:00:00.000Z");
  assert.deepEqual(range7.days, ["2026-11-14", "2026-11-15", "2026-11-16", "2026-11-17", "2026-11-18", "2026-11-19", "2026-11-20"]);
  assert.equal(buildRange("30d", NOW, ZONE).days.length, 30);
  assert.equal(parseRange(undefined), "7d");
  assert.equal(parseRange("30d"), "30d");
  assert.equal(parseRange("bogus"), "7d");
  assert.equal(parseTab("sleep"), "sleep");
  assert.equal(parseTab("x"), "overview");
});

test("just after Manila midnight 'today' is the new day, and 00:01 UTC is not midnight", () => {
  const justAfter = new Date("2026-11-19T16:00:30.000Z"); // 12:00:30 AM Nov 20 Manila
  assert.deepEqual(buildRange("today", justAfter, ZONE).days, ["2026-11-20"]);
  const lateUtc = new Date("2026-11-19T15:59:00.000Z"); // 11:59 PM Nov 19 Manila
  assert.deepEqual(buildRange("today", lateUtc, ZONE).days, ["2026-11-19"]);
});

test("a log at 23:59 and one at 00:00 land on different days; the 00:00 one is today", () => {
  const logs = [log("pee", "2026-11-19T15:59:00.000Z"), log("pee", "2026-11-19T16:00:00.000Z")];
  const o = overviewStats(logs, [], range7, NOW, ZONE);
  assert.equal(o.pee.days.find((d) => d.day === "2026-11-19")!.value, 1);
  assert.equal(o.pee.days.find((d) => d.day === "2026-11-20")!.value, 1);
  assert.equal(overviewStats(logs, [], rangeToday, NOW, ZONE).pee.total, 1, "only the 00:00 log is in today");
});

test("overview counts per kind with per-day averages, and diaper changes use the shared definition", () => {
  const logs = [
    log("pee", "2026-11-20T01:00:00.000Z", { diaper_changed: true }),
    log("pee", "2026-11-20T02:00:00.000Z", { diaper_changed: false }),
    log("poop", "2026-11-19T02:00:00.000Z", { diaper_changed: true }),
    log("diaper_change", "2026-11-18T02:00:00.000Z"),
    log("feed", "2026-11-20T03:00:00.000Z", { diaper_changed: true }), // the tag on a feed is ignored
    log("milk", "2026-11-20T03:00:00.000Z"),
    log("pee", "2026-11-01T03:00:00.000Z"), // outside the range
  ];
  const o = overviewStats(logs, [], range7, NOW, ZONE);
  assert.deepEqual([o.pee.total, o.poop.total, o.feeds.total, o.diaperChanges.total], [2, 1, 1, 3]);
  assert.equal(o.pee.perDay, 2 / 6.5, "12:00 PM today is half a day");
  assert.equal(o.diaperChanges.days.length, 7);
});

test("empty ranges give zeros, never NaN", () => {
  const o = overviewStats([], [], range7, NOW, ZONE);
  for (const s of [o.pee, o.poop, o.feeds, o.diaperChanges]) assert.deepEqual([s.total, s.perDay], [0, 0]);
  assert.equal(o.sleep.totalMinutes, 0);
  assert.equal(o.sleep.perDayMinutes, 0);
  const f = feedingStats([], range7, ZONE);
  assert.deepEqual([f.averageGapMinutes, f.linkedShare, f.linked, f.unlinked], [null, null, 0, 0]);
  const m = milkStats([], range7, ZONE);
  assert.deepEqual([m.finished, m.leftover, m.discarded, m.wasted, m.averagePumpToUseMinutes], [0, 0, 0, 0, null]);
  const s = sleepTab([], range7, NOW, ZONE);
  assert.equal(s.hasData, false);
  assert.deepEqual([s.stats.napCount, s.stats.nightCount, s.stats.longestMinutes], [0, 0, 0]);
  assert.equal(formatAverage(NaN), "0");
  assert.equal(formatMinutes(null), "–");
  assert.equal(formatPercent(null), "–");
});

test("feeds: gap average needs two feeds, and linked versus not linked is counted", () => {
  const one = feedingStats([log("feed", "2026-11-20T01:00:00.000Z")], range7, ZONE);
  assert.equal(one.averageGapMinutes, null);
  const logs = [
    log("feed", "2026-11-20T01:00:00.000Z", { milk_batch_id: "b1" }),
    log("feed", "2026-11-20T04:00:00.000Z"),
    log("feed", "2026-11-19T22:00:00.000Z"),
  ];
  const f = feedingStats(logs, range7, ZONE);
  assert.equal(f.averageGapMinutes, 180); // 22:00 -> 01:00 -> 04:00
  assert.deepEqual([f.linked, f.unlinked], [1, 2]);
  assert.equal(formatPercent(f.linkedShare), "33%");
  assert.equal(f.feeds.total, 3);
});

const batch = (id: string, events: [string, string][]) => ({ id, events: events.map(([kind, at]) => ({ kind, at })) });

test("milk: a batch pumped before the range but used inside it counts its use, pump delay included", () => {
  const old = batch("old", [["pumped", "2026-11-01T02:00:00.000Z"], ["moved_freezer", "2026-11-01T02:00:00.000Z"], ["finished", "2026-11-18T02:00:00.000Z"]]);
  const m = milkStats([old], range7, ZONE);
  assert.equal(m.pumped.total, 0, "not pumped in range");
  assert.equal(m.finished, 1);
  assert.equal(m.firstUseCount, 1);
  assert.equal(m.averagePumpToUseMinutes, 17 * 24 * 60);
  assert.equal(milkStats([old], buildRange("30d", NOW, ZONE), ZONE).pumped.total, 1, "pumped inside a 30 day range");
});

test("milk: finished, leftover and discarded are counted once per batch; wasted means discarded without ever being fed", () => {
  const fed = batch("fed", [["pumped", "2026-11-19T00:00:00.000Z"], ["leftover", "2026-11-19T01:00:00.000Z"], ["finished", "2026-11-19T02:00:00.000Z"]]);
  const fedThenDiscarded = batch("fd", [["pumped", "2026-11-19T00:00:00.000Z"], ["leftover", "2026-11-19T01:00:00.000Z"], ["discarded", "2026-11-19T05:00:00.000Z"]]);
  const wasted = batch("w", [["pumped", "2026-11-18T00:00:00.000Z"], ["discarded", "2026-11-18T06:00:00.000Z"]]);
  const m = milkStats([fed, fedThenDiscarded, wasted], range7, ZONE);
  assert.deepEqual([m.pumped.total, m.finished, m.leftover, m.discarded, m.wasted], [3, 1, 2, 2, 1]);
  // first uses: fed (1h), fedThenDiscarded (1h); wasted never used
  assert.equal(m.averagePumpToUseMinutes, 60);
  assert.equal(m.firstUseCount, 2);
});

test("milk: steps at 23:59 and 00:00 fall on different days; steps outside the range are ignored", () => {
  const b = batch("a", [["pumped", "2026-11-19T15:59:00.000Z"]]);
  const c = batch("b", [["pumped", "2026-11-19T16:00:00.000Z"]]);
  const m = milkStats([b, c], range7, ZONE);
  assert.equal(m.pumped.days.find((d) => d.day === "2026-11-19")!.value, 1);
  assert.equal(m.pumped.days.find((d) => d.day === "2026-11-20")!.value, 1);
  assert.equal(milkStats([batch("x", [["pumped", "2026-10-01T00:00:00.000Z"], ["discarded", "2026-10-01T05:00:00.000Z"]])], range7, ZONE).wasted, 0);
});

test("sleep: a session crossing midnight is split between days, and an open one counts up to now", () => {
  const night = { started_at: "2026-11-19T14:00:00.000Z", ended_at: "2026-11-19T22:00:00.000Z" }; // 10 PM Nov 19 -> 6 AM Nov 20
  const s = sleepTab([night], range7, NOW, ZONE);
  const by = (day: string) => s.days.find((d) => d.day === day)!.value;
  assert.equal(by("2026-11-19"), 120);
  assert.equal(by("2026-11-20"), 360);
  assert.equal(s.stats.totalMinutes, 480);
  assert.equal(s.stats.longestMinutes, 480);
  assert.equal(s.stats.nightCount, 1);
  const open = sleepTab([{ started_at: "2026-11-20T02:00:00.000Z", ended_at: null }], rangeToday, NOW, ZONE);
  assert.equal(open.stats.totalMinutes, 120, "10 AM to noon");
  assert.equal(open.stats.napCount, 1);
});

test("sleep: a session that started before the range counts only its in-range part, and is not counted as a nap or night", () => {
  const before = { started_at: "2026-11-19T10:00:00.000Z", ended_at: "2026-11-19T17:00:00.000Z" }; // 6 PM Nov 19 -> 1 AM Nov 20
  const s = sleepTab([before], rangeToday, NOW, ZONE);
  assert.equal(s.stats.totalMinutes, 60);
  assert.equal(s.stats.longestMinutes, 60);
  assert.equal(s.stats.napCount + s.stats.nightCount, 0);
  assert.equal(s.hasData, true);
  assert.equal(s.stats.averageMinutesPerDay, undefined, "Today shows totals only");
  assert.equal(formatMinutes(s.stats.totalMinutes), "1h 0m");
});

// ---- averages divide by elapsed days ----

const at = (iso: string) => new Date(iso);
const FEEDS = [log("feed", "2026-11-19T20:00:00.000Z"), log("feed", "2026-11-20T01:00:00.000Z"), log("feed", "2026-11-18T01:00:00.000Z"), log("feed", "2026-11-17T01:00:00.000Z")];

test("elapsed days: 6 completed days plus today's share, with 06:00 and 22:00 Manila giving different divisors", () => {
  const morning = buildRange("7d", at("2026-11-19T22:00:00.000Z"), ZONE); // 6:00 AM Nov 20
  const evening = buildRange("7d", at("2026-11-20T14:00:00.000Z"), ZONE); // 10:00 PM Nov 20
  assert.equal(morning.elapsedDays, 6.25);
  assert.equal(evening.elapsedDays, 6 + 22 / 24);
  assert.equal(buildRange("30d", at("2026-11-19T22:00:00.000Z"), ZONE).elapsedDays, 29.25);
});

test("the same logs average lower in the morning than the evening would suggest, never over-dividing a partial day", () => {
  const morning = buildRange("7d", at("2026-11-19T22:00:00.000Z"), ZONE);
  const evening = buildRange("7d", at("2026-11-20T14:00:00.000Z"), ZONE);
  const feeds = FEEDS.slice(0, 3); // all before 6 AM Nov 20
  assert.equal(overviewStats(feeds, [], morning, at("2026-11-19T22:00:00.000Z"), ZONE).feeds.perDay, 3 / 6.25);
  assert.equal(overviewStats(feeds, [], evening, at("2026-11-20T14:00:00.000Z"), ZONE).feeds.perDay, 3 / (6 + 22 / 24));
});

test("the Today range alone still has an elapsed-days divisor internally, with a one hour floor just after midnight", () => {
  assert.equal(buildRange("today", at("2026-11-20T04:00:00.000Z"), ZONE).elapsedDays, 0.5);
  assert.equal(buildRange("today", at("2026-11-20T14:00:00.000Z"), ZONE).elapsedDays, 22 / 24);
  const justAfterMidnight = at("2026-11-19T16:00:30.000Z");
  const r = buildRange("today", justAfterMidnight, ZONE);
  assert.equal(r.elapsedDays, 1 / 24);
  assert.equal(buildRange("today", at("2026-11-20T15:59:59.000Z"), ZONE).elapsedDays <= 1, true);
});

test("sleep, diaper and milk averages use the same divisor as feeds", () => {
  const now = at("2026-11-19T22:00:00.000Z"); // 6:00 AM Nov 20
  const range = buildRange("7d", now, ZONE);
  const sleep = [{ started_at: "2026-11-19T14:00:00.000Z", ended_at: "2026-11-19T21:00:00.000Z" }]; // 420 min
  const o = overviewStats([log("pee", "2026-11-19T21:00:00.000Z", { diaper_changed: true })], sleep, range, now, ZONE);
  assert.equal(o.sleep.perDayMinutes, 420 / 6.25);
  assert.equal(sleepTab(sleep, range, now, ZONE).stats.averageMinutesPerDay, 420 / 6.25);
  assert.equal(o.diaperChanges.perDay, 1 / 6.25);
  assert.equal(milkStats([batch("p", [["pumped", "2026-11-19T20:00:00.000Z"]])], range, ZONE).pumped.perDay, 1 / 6.25);
});

// ---- Today shows raw totals only ----

const keysDeep = (value: unknown): string[] =>
  Array.isArray(value) ? value.flatMap(keysDeep)
    : value && typeof value === "object" && !(value instanceof Date)
      ? Object.entries(value).flatMap(([k, v]) => [k, ...keysDeep(v)]) : [];
const isAverageKey = (key: string) => /perDay|average/i.test(key);

test("the Today view model has totals but no average fields anywhere", () => {
  const sleep = [{ started_at: "2026-11-20T00:00:00.000Z", ended_at: "2026-11-20T02:00:00.000Z" }];
  const logs = [log("pee", "2026-11-20T01:00:00.000Z", { diaper_changed: true }), log("feed", "2026-11-20T01:30:00.000Z", { milk_batch_id: "b" }), log("feed", "2026-11-20T02:30:00.000Z")];
  const batches = [batch("m", [["pumped", "2026-11-20T01:00:00.000Z"], ["finished", "2026-11-20T02:00:00.000Z"]])];
  const o = overviewStats(logs, sleep, rangeToday, NOW, ZONE);
  const m = milkStats(batches, rangeToday, ZONE);
  const sl = sleepTab(sleep, rangeToday, NOW, ZONE);
  assert.deepEqual([o.pee.total, o.feeds.total, o.diaperChanges.total, o.sleep.totalMinutes, m.pumped.total, sl.stats.totalMinutes], [1, 2, 1, 120, 1, 120]);
  // Gap between feeds and pump-to-use time are measured values, not per-day projections, so they remain.
  const f = feedingStats(logs, rangeToday, ZONE);
  assert.equal(f.averageGapMinutes, 60);
  assert.equal(m.averagePumpToUseMinutes, 60);
  for (const [name, model] of [["overview", o], ["sleep tab", sl], ["milk pumped", m.pumped], ["feeds", f.feeds]] as const) {
    assert.deepEqual(keysDeep(model).filter(isAverageKey), [], `${name} has no per-day average field`);
  }
});

test("7 and 30 day views keep their per-day averages on the elapsed-days divisor", () => {
  const logs = [log("feed", "2026-11-19T02:00:00.000Z"), log("feed", "2026-11-18T02:00:00.000Z"), log("feed", "2026-11-01T02:00:00.000Z")];
  const sleep = [{ started_at: "2026-11-19T14:00:00.000Z", ended_at: "2026-11-19T17:00:00.000Z" }]; // 180 min
  for (const [key, days] of [["7d", 6.5], ["30d", 29.5]] as const) {
    const range = buildRange(key, NOW, ZONE);
    const o = overviewStats(logs, sleep, range, NOW, ZONE);
    const inRange = key === "7d" ? 2 : 3;
    assert.equal(o.feeds.perDay, inRange / days);
    assert.equal(o.sleep.perDayMinutes, 180 / days);
    assert.equal(sleepTab(sleep, range, NOW, ZONE).stats.averageMinutesPerDay, 180 / days);
    assert.equal(feedingStats(logs, range, ZONE).feeds.perDay, inRange / days);
    assert.equal(milkStats([], range, ZONE).pumped.perDay, 0);
  }
});
