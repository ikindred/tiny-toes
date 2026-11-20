import { test } from "node:test";
import assert from "node:assert/strict";
import { dateInZone } from "./age.ts";
import {
  addDays, dayHeading, formatDayCounts, groupLogsByDay, isQuickKind, parsePages, quickHref, startOfDayIso, windowStartYmd,
} from "./quick-days.ts";

const manilaDay = (iso: string) => dateInZone(new Date(iso), "Asia/Manila");
const log = (id: string, kind: string, logged_at: string) => ({ id, kind, logged_at });

test("a log at 11:50 PM Manila stays on that day; 12:05 AM lands on the next", () => {
  assert.equal(manilaDay("2026-11-17T15:50:00.000Z"), "2026-11-17"); // 11:50 PM Nov 17 Manila (still Nov 17 in UTC too)
  assert.equal(manilaDay("2026-11-17T16:05:00.000Z"), "2026-11-18"); // 12:05 AM Nov 18 Manila (Nov 17 in UTC)
  const groups = groupLogsByDay([
    log("b", "poop", "2026-11-17T16:05:00.000Z"),
    log("a", "pee", "2026-11-17T15:50:00.000Z"),
  ], manilaDay);
  assert.deepEqual(groups.map((g) => g.day), ["2026-11-18", "2026-11-17"]);
  assert.deepEqual(groups.map((g) => g.logs.map((l) => l.id)), [["b"], ["a"]]);
});

test("groups are newest day first, rows keep order, and counts are per kind", () => {
  const groups = groupLogsByDay([
    log("1", "feed", "2026-11-19T06:00:00.000Z"),
    log("2", "pee", "2026-11-19T04:00:00.000Z"),
    log("3", "feed", "2026-11-19T02:00:00.000Z"),
    log("4", "milk", "2026-11-18T05:00:00.000Z"),
    log("5", "mystery", "2026-11-18T04:00:00.000Z"),
  ], manilaDay);
  assert.equal(groups.length, 2);
  assert.deepEqual(groups[0].logs.map((l) => l.id), ["1", "2", "3"]);
  assert.deepEqual(groups[0].counts, { feed: 2, pee: 1 });
  assert.deepEqual(groups[1].counts, { milk: 1 }); // unknown kinds are listed but not counted
});

test("grouping does not mutate its input", () => {
  const input = [log("1", "pee", "2026-11-19T06:00:00.000Z")];
  const snapshot = JSON.stringify(input);
  groupLogsByDay(input, manilaDay);
  assert.equal(JSON.stringify(input), snapshot);
});

test("day counts text: order, plurals, and omitted zeros", () => {
  assert.equal(formatDayCounts({ feed: 3, pee: 5, poop: 2 }), "3 feeds · 5 pees · 2 poops");
  assert.equal(formatDayCounts({ feed: 1 }), "1 feed");
  assert.equal(formatDayCounts({ poop: 1, milk: 1 }), "1 poop · 1 milk note");
  assert.equal(formatDayCounts({ milk: 2 }), "2 milk notes");
  assert.equal(formatDayCounts({ pee: 0 }), "");
  assert.equal(formatDayCounts({}), "");
});

test("day headings: Today, Yesterday, then a short date", () => {
  assert.equal(dayHeading("2026-11-19", "2026-11-19"), "Today");
  assert.equal(dayHeading("2026-11-18", "2026-11-19"), "Yesterday");
  assert.equal(dayHeading("2026-11-17", "2026-11-19"), "Tue, Nov 17");
  assert.equal(dayHeading("2026-12-31", "2027-01-01"), "Yesterday");
  assert.equal(dayHeading("2026-12-30", "2027-01-01"), "Wed, Dec 30, 2026");
});

test("addDays crosses month, year and leap-day boundaries", () => {
  assert.equal(addDays("2026-03-01", -1), "2026-02-28");
  assert.equal(addDays("2028-03-01", -1), "2028-02-29");
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
  assert.equal(addDays("2026-11-19", 0), "2026-11-19");
});

test("paging windows: 7 days per page, today included, no gap or overlap between pages", () => {
  assert.equal(windowStartYmd("2026-11-19", 1), "2026-11-13");
  assert.equal(windowStartYmd("2026-11-19", 2), "2026-11-06");
  // page 2 starts exactly the day before page 1's start would have been shown, so cumulative loads never duplicate
  assert.equal(addDays(windowStartYmd("2026-11-19", 1), -1), "2026-11-12");
  assert.equal(addDays(windowStartYmd("2026-11-19", 2), 7), windowStartYmd("2026-11-19", 1));
});

test("start of a local day as a UTC instant", () => {
  assert.equal(startOfDayIso("2026-11-19", "+08:00"), "2026-11-18T16:00:00.000Z");
  assert.equal(manilaDay(startOfDayIso("2026-11-19", "+08:00")), "2026-11-19");
  assert.equal(manilaDay("2026-11-18T15:59:59.000Z"), "2026-11-18");
});

test("?pages= is clamped to a sane range", () => {
  assert.equal(parsePages(undefined), 1);
  assert.equal(parsePages(""), 1);
  assert.equal(parsePages("abc"), 1);
  assert.equal(parsePages("0"), 1);
  assert.equal(parsePages("-4"), 1);
  assert.equal(parsePages("3"), 3);
  assert.equal(parsePages("9999"), 52);
});

test("quick kind guard and URLs", () => {
  assert.equal(isQuickKind("poop"), true);
  assert.equal(isQuickKind("milk"), true);
  assert.equal(isQuickKind("nap"), false);
  assert.equal(isQuickKind(undefined), false);
  assert.equal(quickHref({ kind: null, pages: 1 }), "/quick");
  assert.equal(quickHref({ kind: "poop", pages: 1 }), "/quick?kind=poop");
  assert.equal(quickHref({ kind: "poop", pages: 2 }), "/quick?kind=poop&pages=2");
  assert.equal(quickHref({ kind: null, pages: 3 }), "/quick?pages=3");
});

// ---- diaper changes in the daily timeline ----

test("each day counts diaper changes: tagged pee/poop plus dry changes, and untagged logs do not count", () => {
  const groups = groupLogsByDay([
    { id: "1", kind: "pee", logged_at: "2026-11-17T01:00:00.000Z", diaper_changed: true },
    { id: "2", kind: "pee", logged_at: "2026-11-17T02:00:00.000Z", diaper_changed: false },
    { id: "3", kind: "poop", logged_at: "2026-11-17T03:00:00.000Z", diaper_changed: true },
    { id: "4", kind: "diaper_change", logged_at: "2026-11-17T04:00:00.000Z" },
    { id: "5", kind: "feed", logged_at: "2026-11-17T05:00:00.000Z" },
    { id: "6", kind: "diaper_change", logged_at: "2026-11-18T01:00:00.000Z" },
  ], manilaDay);
  assert.deepEqual(groups.map((g) => [g.day, g.diaperChanges]), [["2026-11-18", 1], ["2026-11-17", 3]]);
});

test("a dry change is not counted as a pee, a poop or a feed, only as a diaper change", () => {
  const [group] = groupLogsByDay([{ id: "1", kind: "diaper_change", logged_at: "2026-11-17T01:00:00.000Z" }], manilaDay);
  assert.deepEqual(group.counts, {});
  assert.equal(formatDayCounts(group.counts, group.diaperChanges), "1 diaper change");
});

test("the day summary appends diaper changes last, with the right plural", () => {
  assert.equal(formatDayCounts({ feed: 3, pee: 5, poop: 2 }, 4), "3 feeds · 5 pees · 2 poops · 4 diaper changes");
  assert.equal(formatDayCounts({ pee: 1 }, 1), "1 pee · 1 diaper change");
  assert.equal(formatDayCounts({ pee: 2 }, 0), "2 pees");
  assert.equal(formatDayCounts({}, 0), "");
});
