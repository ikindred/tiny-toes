import { test } from "node:test";
import assert from "node:assert/strict";
import { dateBlock, groupAppointments, groupOf, localParts, parseAppointmentForm, timeLabel } from "./appointments.ts";
import { feedingVisibility, overviewVisibility, sleepVisibility } from "./analytics-view.ts";
import { buildRange, feedingStats, milkStats, overviewStats, sleepTab } from "./analytics.ts";

const TZ = "Asia/Manila";
const ZONE = { timeZone: TZ, utcOffset: "+08:00" };
const NOW = new Date("2026-11-20T04:00:00.000Z"); // 12:00 PM Fri Nov 20 Manila
const at = (local: string) => new Date(`${local}:00+08:00`).toISOString();

// ---- appointment groups ----

test("today, this week, later and past, with the day boundaries at Manila midnight", () => {
  const g = (local: string) => groupOf(at(local), NOW, TZ);
  assert.equal(g("2026-11-19T23:59"), "past", "last minute of yesterday");
  assert.equal(g("2026-11-20T00:00"), "today", "first minute of today");
  assert.equal(g("2026-11-20T09:00"), "today", "earlier today still reads Today");
  assert.equal(g("2026-11-20T23:59"), "today");
  assert.equal(g("2026-11-21T00:00"), "thisWeek", "tomorrow");
  assert.equal(g("2026-11-26T23:59"), "thisWeek", "six days out");
  assert.equal(g("2026-11-27T00:00"), "later", "seven days out");
  assert.equal(g("2027-03-01T10:00"), "later");
});

test("a UTC date that is already tomorrow in Manila belongs to tomorrow", () => {
  // 4:30 PM UTC Nov 20 is 12:30 AM Nov 21 in Manila.
  assert.equal(groupOf("2026-11-20T16:30:00.000Z", NOW, TZ), "thisWeek");
  assert.equal(groupOf("2026-11-20T15:30:00.000Z", NOW, TZ), "today");
});

test("groups are sorted: upcoming soonest first, past newest first, empty groups stay empty", () => {
  const rows = ["2026-12-25T10:00", "2026-11-20T15:00", "2026-11-18T09:00", "2026-11-22T09:00", "2026-11-20T08:00", "2026-11-10T09:00"]
    .map((local, i) => ({ id: String(i), starts_at: at(local) }));
  const g = groupAppointments(rows, NOW, TZ);
  assert.deepEqual(g.today.map((r) => r.id), ["4", "1"]);
  assert.deepEqual(g.thisWeek.map((r) => r.id), ["3"]);
  assert.deepEqual(g.later.map((r) => r.id), ["0"]);
  assert.deepEqual(g.past.map((r) => r.id), ["2", "5"], "yesterday before last week");
  assert.deepEqual(groupAppointments([], NOW, TZ), { today: [], thisWeek: [], later: [], past: [] });
});

test("date block, time and the edit form's local parts read in Manila time", () => {
  assert.deepEqual(dateBlock(at("2026-11-05T09:00"), TZ), { day: "5", month: "NOV" });
  assert.equal(timeLabel(at("2026-11-05T14:05"), TZ), "2:05 PM");
  assert.deepEqual(localParts(at("2026-11-05T09:00"), TZ), { date: "2026-11-05", time: "09:00" });
  assert.deepEqual(localParts("2026-11-04T16:30:00.000Z", TZ), { date: "2026-11-05", time: "00:30" }, "past midnight Manila");
});

test("the appointment form: required title and date, a 09:00 default time, optional location and notes", () => {
  const form = (fields: Record<string, string>) => (name: string) => fields[name] ?? null;
  const ok = parseAppointmentForm(form({ title: " Vaccine ", date: "2026-11-25", location: "Clinic", notes: "" }), "+08:00");
  assert.deepEqual([ok.title, ok.startsAt.toISOString(), ok.location, ok.notes], ["Vaccine", "2026-11-25T01:00:00.000Z", "Clinic", null]);
  assert.throws(() => parseAppointmentForm(form({ date: "2026-11-25" }), "+08:00"), /what the appointment/);
  assert.throws(() => parseAppointmentForm(form({ title: "x" }), "+08:00"), /date/);
  assert.throws(() => parseAppointmentForm(form({ title: "x", date: "2026-11-25", time: "25:00" }), "+08:00"), /valid time/);
});

// ---- analytics: no data versus partial data ----

test("a range with no logs at all is empty on every tab; any data makes only its own cards show", () => {
  const range = buildRange("7d", NOW, ZONE);
  const empty = overviewStats([], [], range, NOW, ZONE);
  assert.equal(overviewVisibility(empty).isEmpty, true);
  assert.equal(feedingVisibility(feedingStats([], range, ZONE), milkStats([], range, ZONE)).isEmpty, true);
  assert.equal(sleepVisibility(sleepTab([], range, NOW, ZONE)).isEmpty, true);

  const partial = overviewStats([{ kind: "pee", logged_at: "2026-11-20T01:00:00.000Z" }], [], range, NOW, ZONE);
  assert.deepEqual(overviewVisibility(partial), { pee: true, poop: false, feeds: false, diaperChanges: false, sleep: false, isEmpty: false });
  const withChange = overviewStats([{ kind: "poop", logged_at: "2026-11-20T01:00:00.000Z", diaper_changed: true }], [], range, NOW, ZONE);
  assert.deepEqual([overviewVisibility(withChange).poop, overviewVisibility(withChange).diaperChanges, overviewVisibility(withChange).pee], [true, true, false]);
  const sleeping = overviewStats([], [{ started_at: "2026-11-20T01:00:00.000Z", ended_at: "2026-11-20T02:00:00.000Z" }], range, NOW, ZONE);
  assert.deepEqual([overviewVisibility(sleeping).sleep, overviewVisibility(sleeping).isEmpty], [true, false]);
});

test("feeding tab: feeds without milk data show the feed cards but not the milk ones, and one feed has no gap yet", () => {
  const range = buildRange("7d", NOW, ZONE);
  const oneFeed = feedingVisibility(feedingStats([{ kind: "feed", logged_at: "2026-11-20T01:00:00.000Z" }], range, ZONE), milkStats([], range, ZONE));
  assert.deepEqual(oneFeed, { feeds: true, gap: false, linked: true, pumped: false, milkOutcomes: false, isEmpty: false });
  const milkOnly = feedingVisibility(feedingStats([], range, ZONE), milkStats([{ id: "m", events: [{ kind: "pumped", at: "2026-11-20T01:00:00.000Z" }] }], range, ZONE));
  assert.deepEqual([milkOnly.feeds, milkOnly.pumped, milkOnly.isEmpty], [false, true, false]);
});
