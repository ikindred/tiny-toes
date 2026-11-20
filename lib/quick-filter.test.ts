import { test } from "node:test";
import assert from "node:assert/strict";
import { dateInZone } from "./age.ts";
import { emptyMessage, filterSections, matchesFilter, parseInitialFilter, resultCountText, showsClear, showsEmptyNote } from "./quick-filter.ts";
import { quickHref } from "./quick-days.ts";

const dayOf = (iso: string) => dateInZone(new Date(iso), "Asia/Manila");
const log = (id: string, kind: string, logged_at: string, extra: object = {}) => ({ id, kind, logged_at, ...extra });
const LOGS = [
  log("a", "pee", "2026-11-20T03:00:00.000Z", { diaper_changed: true }),
  log("b", "feed", "2026-11-20T02:00:00.000Z"),
  log("c", "sleep", "2026-11-19T14:00:00.000Z"),
  log("d", "poop", "2026-11-19T03:00:00.000Z"),
  log("e", "pee", "2026-11-18T03:00:00.000Z"),
  log("f", "milk", "2026-11-18T01:00:00.000Z"),
  log("g", "diaper_change", "2026-11-18T00:00:00.000Z"), // legacy row: shows under All only
];

test("All shows every row, grouped by Manila day, newest day first", () => {
  const sections = filterSections(LOGS, null, dayOf);
  assert.deepEqual(sections.map((s) => s.day), ["2026-11-20", "2026-11-19", "2026-11-18"].map((d) => d), "sleep at 10 PM Nov 19 stays on Nov 19");
  assert.deepEqual(sections.map((s) => s.logs.length), [2, 2, 3]);
});

test("a kind filter keeps only that kind, hides days that become empty, and counts what is shown", () => {
  const pee = filterSections(LOGS, "pee", dayOf);
  assert.deepEqual(pee.map((s) => [s.day, s.logs.map((l) => l.id), s.counts.pee]), [["2026-11-20", ["a"], 1], ["2026-11-18", ["e"], 1]]);
  assert.deepEqual(filterSections(LOGS, "sleep", dayOf).map((s) => s.day), ["2026-11-19"]);
  assert.deepEqual(filterSections(LOGS, "milk", dayOf).map((s) => s.logs[0].id), ["f"]);
  assert.equal(pee[0].diaperChanges, 1, "the section's diaper changes follow the shown rows");
  assert.equal(filterSections(LOGS, "feed", dayOf)[0].diaperChanges, 0);
});

test("legacy diaper_change rows appear under All and under no chip", () => {
  assert.ok(filterSections(LOGS, null, dayOf).some((s) => s.logs.some((l) => l.id === "g")));
  for (const filter of ["pee", "poop", "sleep", "feed", "milk"] as const) {
    assert.equal(filterSections(LOGS, filter, dayOf).some((s) => s.logs.some((l) => l.id === "g")), false, filter);
  }
});

test("a filter with no matches gives no sections and a friendly message, never a blank list", () => {
  const none = filterSections(LOGS.filter((l) => l.kind !== "poop" && l.kind !== "d"), "poop", dayOf);
  assert.deepEqual(none, []);
  assert.equal(emptyMessage("pee", 1), "No pee notes in the last 7 days.");
  assert.equal(emptyMessage("poop", 2), "No poop notes in the last 14 days.");
  assert.equal(emptyMessage("sleep", 1), "No sleep notes in the last 7 days.");
  assert.equal(emptyMessage(null, 1), "Nothing logged yet.");
  assert.deepEqual(filterSections([], null, dayOf), []);
});

test("matching and the original array are untouched (no mutation)", () => {
  const before = JSON.stringify(LOGS);
  filterSections(LOGS, "pee", dayOf);
  assert.equal(JSON.stringify(LOGS), before);
  assert.equal(matchesFilter("pee", null), true);
  assert.equal(matchesFilter("pee", "poop"), false);
});

test("the initial filter comes from the URL, and anything else (including the removed diaper chip) means All", () => {
  for (const kind of ["pee", "poop", "feed", "milk", "sleep"] as const) assert.equal(parseInitialFilter(kind), kind);
  for (const bad of [undefined, null, "", "diaper_change", "PEE", "pee,poop", "drop table"]) assert.equal(parseInitialFilter(bad), null, String(bad));
});

test("the URL written by a chip tap round-trips through the initial-filter parser", () => {
  for (const kind of [null, "pee", "sleep"] as const) {
    const url = new URL(quickHref({ kind, pages: 1 }), "https://x.test");
    assert.equal(parseInitialFilter(url.searchParams.get("kind")), kind);
  }
  assert.equal(quickHref({ kind: "milk", pages: 2 }), "/quick?kind=milk&pages=2");
});

// ---- the filter card ----

const countOf = (filter: Parameters<typeof filterSections>[1]) =>
  filterSections(LOGS, filter, dayOf).reduce((total, section) => total + section.logs.length, 0);

test("the result count reads '12 notes' and follows the filter", () => {
  assert.equal(resultCountText(12), "12 notes");
  assert.equal(resultCountText(1), "1 note");
  assert.equal(resultCountText(0), "0 notes");
  assert.equal(resultCountText(countOf(null)), "7 notes", "All counts every row, legacy ones too");
  assert.equal(resultCountText(countOf("pee")), "2 notes");
  assert.equal(resultCountText(countOf("poop")), "1 note");
  assert.equal(resultCountText(countOf("sleep")), "1 note");
});

test("Clear shows only while a filter other than All is active", () => {
  assert.equal(showsClear(null), false);
  for (const filter of ["pee", "poop", "sleep", "feed", "milk"] as const) assert.equal(showsClear(filter), true, filter);
});

test("a filter with no notes shows the one friendly note instead of empty cards, and a failed load shows no empty note", () => {
  const none = LOGS.filter((l) => l.kind !== "feed");
  const feedCount = filterSections(none, "feed", dayOf).reduce((n, s) => n + s.logs.length, 0);
  assert.equal(feedCount, 0);
  assert.equal(showsEmptyNote(feedCount, false), true);
  assert.equal(emptyMessage("feed", 1), "No feed notes in the last 7 days.");
  assert.equal(filterSections(none, "feed", dayOf).length, 0, "no empty day cards");
  assert.equal(showsEmptyNote(3, false), false);
  assert.equal(showsEmptyNote(0, true), false, "an error has its own message");
  assert.equal(showsEmptyNote(0, false), true, "nothing logged at all");
});
