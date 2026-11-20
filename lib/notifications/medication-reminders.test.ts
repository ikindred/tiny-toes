import { test } from "node:test";
import assert from "node:assert/strict";
import { NOTIFICATION_KINDS, type BabyData, type MedicationRow } from "./registry.ts";
import { dedupeKey, makeWindow } from "./windows.ts";

const OFFSET = "+08:00";
const MIN = 60_000;
const KIND = NOTIFICATION_KINDS.find((k) => k.id === "medication_due")!;
const MISSED = NOTIFICATION_KINDS.find((k) => k.id === "missed_medication")!;
const at = (iso: string) => new Date(iso);

const med = (extra: Partial<MedicationRow> = {}): MedicationRow => ({
  id: "m1", name: "Vitamin D", dose: "1 mL", times: ["08:00", "20:00"], start_date: "2026-11-01", end_date: null, active: true, ...extra,
});
const data = (medications: MedicationRow[], given: string[] = []): BabyData => ({
  babyId: "b1", babyName: "Kyra", birthDate: null, appointments: [], milkEntries: [], medications, givenDoses: new Set(given),
});
/** Doses due in the 15-minute window ending at `now` (what the cron sees). */
const due = (medications: MedicationRow[], now: string, given: string[] = []) =>
  KIND.findDue({ window: makeWindow(at(now)), prefs: undefined as never, data: data(medications, given), utcOffset: OFFSET });

test("a dose is due in exactly one 5-minute cron window: the one that first reaches its time", () => {
  const dose = "2026-11-20T00:00:00.000Z"; // 08:00 Manila
  const windows = [-10, -5, 0, 5, 10].map((m) => due([med()], new Date(at(dose).getTime() + m * MIN).toISOString()).items.length);
  // Each cron window looks back 15 minutes, so a late or retried run still finds it; dedupe makes the send happen once.
  assert.deepEqual(windows, [0, 0, 1, 1, 1]);
  const fiveMinWindows = (nowMin: number) => KIND.findDue({
    window: { from: new Date(at(dose).getTime() + (nowMin - 5) * MIN), to: new Date(at(dose).getTime() + nowMin * MIN) },
    prefs: undefined as never, data: data([med()]), utcOffset: OFFSET,
  }).items.length;
  assert.deepEqual([-5, 0, 5, 10].map(fiveMinWindows), [0, 1, 0, 0], "half-open (from, to]: never in two consecutive windows");
});

test("doses across midnight: 00:00 and 23:58 each fall in the right window and carry their own local date", () => {
  const meds = [med({ times: ["23:58", "00:00"] })];
  // 23:58 Nov 19 Manila = 15:58Z; 00:00 Nov 20 Manila = 16:00Z. A window ending 00:05 Nov 20 sees both.
  const result = due(meds, "2026-11-19T16:05:00.000Z");
  assert.deepEqual(result.items.map((i) => (i.payload as { time: string }).time), ["23:58", "00:00"]);
  assert.deepEqual(result.items.map((i) => i.scheduledFor.toISOString()), ["2026-11-19T15:58:00.000Z", "2026-11-19T16:00:00.000Z"]);
});

test("the dedupe key is per user, medication and exact dose instant, so overlapping or retried runs agree", () => {
  const dose = (now: string) => due([med()], now).items[0];
  const first = dose("2026-11-20T00:02:00.000Z");
  const retry = dose("2026-11-20T00:12:00.000Z");
  const key = (item: typeof first, userId: string) => dedupeKey({ userId, kind: item.kind, refId: item.refId, scheduledFor: item.scheduledFor });
  assert.equal(key(first, "u1"), key(retry, "u1"), "same dose from two overlapping runs: one key");
  assert.notEqual(key(first, "u1"), key(first, "u2"), "each recipient has their own");
  assert.notEqual(key(first, "u1"), key(due([med()], "2026-11-20T12:02:00.000Z").items[0], "u1"), "the 20:00 dose is a different key");
  // Editing the schedule (a time added, the list reordered) does not change the key of a dose that stays.
  const edited = due([med({ times: ["20:00", "08:00", "14:00"] })], "2026-11-20T00:02:00.000Z").items[0];
  assert.equal(key(edited, "u1"), key(first, "u1"));
});

test("end date, start date, stopped and email-off medications send nothing", () => {
  const now = "2026-11-20T00:02:00.000Z"; // 08:02 on Nov 20
  assert.equal(due([med()], now).items.length, 1);
  assert.equal(due([med({ end_date: "2026-11-20" })], now).items.length, 1, "last day is included");
  assert.equal(due([med({ end_date: "2026-11-19" })], now).items.length, 0, "ended yesterday");
  assert.equal(due([med({ start_date: "2026-11-21" })], now).items.length, 0, "not started");
  assert.equal(due([med({ active: false })], now).items.length, 0, "stopped");
  assert.equal(due([med({ email_reminder: false })], now).items.length, 0, "email switched off");
  assert.equal(due([med({ email_reminder: true })], now).items.length, 1);
  assert.equal(due([med({ email_reminder: null })], now).items.length, 1, "older rows without the flag stay on");
});

test("a dose already marked Given before its time is skipped and reported, not emailed", () => {
  const result = due([med()], "2026-11-20T00:02:00.000Z", ["m1|2026-11-20|08:00"]);
  assert.equal(result.items.length, 0);
  assert.deepEqual(result.skipped.map((s) => s.reason), ["already_given"]);
  const other = due([med()], "2026-11-20T12:02:00.000Z", ["m1|2026-11-20|08:00"]);
  assert.equal(other.items.length, 1, "a different dose of the same medication still sends");
});

test("legacy values: '1' and empty send nothing and never throw; the old comma style still works", () => {
  const now = "2026-11-20T00:02:00.000Z";
  assert.doesNotThrow(() => due([med({ times: ["1"] })], now));
  assert.equal(due([med({ times: ["1"] })], now).items.length, 0);
  assert.equal(due([med({ times: [] })], now).items.length, 0);
  assert.equal(due([med({ times: ["08:00", "later"] })], now).items.length, 0, "anything unreadable: nothing until fixed");
  assert.equal(due([med({ times: ["08:00, 20:00"] })], now).items.length, 1);
  const missed = MISSED.findDue({ window: makeWindow(at("2026-11-20T00:40:00.000Z")), prefs: { missedMedDelayMinutes: 30 } as never, data: data([med({ times: ["1"] })]), utcOffset: OFFSET });
  assert.equal(missed.items.length, 0, "missed alerts follow the same schedule");
});

test("the email names the baby, medication, dose, time and notes", () => {
  const item = due([med({ notes: "With food" })], "2026-11-20T00:02:00.000Z").items[0];
  const email = KIND.render(item, { babyName: "Kyra", appUrl: "https://tiny.example", timeZone: "Asia/Manila" });
  assert.match(email.subject, /Kyra: Vitamin D is due at 8:00 AM/);
  assert.match(email.text, /Kyra's Vitamin D \(1 mL\)/);
  assert.match(email.text, /8:00 AM/);
  assert.match(email.text, /Note: With food/);
});
