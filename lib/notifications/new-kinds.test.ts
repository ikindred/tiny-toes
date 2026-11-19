import { test } from "node:test";
import assert from "node:assert/strict";
import { birthdayDueAt, birthdayHeadline, birthdayMilestoneOn } from "./birthdays.ts";
import { MILK_EXPIRING_LEAD_MS, isMilkExpiringNow } from "./milk-expiring.ts";
import { prefSkipReason, resolvePrefs, type PrefsRow } from "./prefs.ts";
import { runNotifications, type NotifyDeps } from "./dispatch.ts";
import { dedupeKey } from "./windows.ts";
import type { BabyData, MilkEntryRow } from "./registry.ts";

const OFFSET = "+08:00";
const MIN = 60_000;

// ---- birthday date resolution ----

test("monthly milestones fall on the same day-of-month for months 1 to 11; month 12 is the yearly one", () => {
  const birth = "2026-06-15";
  assert.deepEqual(birthdayMilestoneOn(birth, "2026-07-15"), { kind: "birthday_monthly", months: 1 });
  assert.deepEqual(birthdayMilestoneOn(birth, "2027-05-15"), { kind: "birthday_monthly", months: 11 });
  assert.deepEqual(birthdayMilestoneOn(birth, "2027-06-15"), { kind: "birthday_yearly", years: 1 });
  assert.deepEqual(birthdayMilestoneOn(birth, "2028-06-15"), { kind: "birthday_yearly", years: 2 });
  assert.equal(birthdayMilestoneOn(birth, "2027-07-15"), null, "no monthly sends after the first year");
  assert.equal(birthdayMilestoneOn(birth, "2026-07-14"), null);
  assert.equal(birthdayMilestoneOn(birth, "2026-06-15"), null, "the day of birth is not a milestone");
  assert.equal(birthdayMilestoneOn(birth, "2026-05-15"), null);
});

test("a short month sends on its last day (born on the 31st or 30th), including leap Februaries", () => {
  assert.deepEqual(birthdayMilestoneOn("2026-01-31", "2026-02-28"), { kind: "birthday_monthly", months: 1 });
  assert.equal(birthdayMilestoneOn("2026-01-31", "2026-02-27"), null);
  assert.deepEqual(birthdayMilestoneOn("2026-01-31", "2026-03-31"), { kind: "birthday_monthly", months: 2 });
  assert.deepEqual(birthdayMilestoneOn("2026-01-31", "2026-04-30"), { kind: "birthday_monthly", months: 3 });
  assert.deepEqual(birthdayMilestoneOn("2026-01-30", "2026-02-28"), { kind: "birthday_monthly", months: 1 });
  assert.deepEqual(birthdayMilestoneOn("2023-08-31", "2024-02-29"), { kind: "birthday_monthly", months: 6 });
  assert.equal(birthdayMilestoneOn("2023-08-31", "2024-02-28"), null);
});

test("a Feb 29 baby celebrates yearly on Feb 28 in non-leap years and Feb 29 in leap years", () => {
  assert.deepEqual(birthdayMilestoneOn("2024-02-29", "2025-02-28"), { kind: "birthday_yearly", years: 1 });
  assert.equal(birthdayMilestoneOn("2024-02-29", "2025-03-01"), null);
  assert.deepEqual(birthdayMilestoneOn("2024-02-29", "2028-02-29"), { kind: "birthday_yearly", years: 4 });
  assert.equal(birthdayMilestoneOn("2024-02-29", "2028-02-28"), null);
  assert.deepEqual(birthdayMilestoneOn("2024-02-29", "2024-03-29"), { kind: "birthday_monthly", months: 1 });
});

test("a birthday is due from 08:00 Manila time on the date, never earlier, and never without a birth date", () => {
  const birth = "2026-06-15";
  const at = (iso: string) => birthdayDueAt(birth, new Date(iso), OFFSET);
  assert.equal(at("2026-07-14T23:59:00.000Z"), null, "7:59 AM Manila");
  assert.equal(at("2026-07-15T00:00:00.000Z")?.dueAt.toISOString(), "2026-07-15T00:00:00.000Z", "8:00 AM Manila");
  assert.equal(at("2026-07-15T15:59:00.000Z")?.milestone.kind, "birthday_monthly", "11:59 PM Manila is still that date");
  assert.equal(at("2026-07-15T16:00:00.000Z"), null, "midnight Manila is the next date");
  assert.equal(birthdayDueAt(null, new Date("2026-07-15T01:00:00.000Z"), OFFSET), null);
});

test("birthday headlines read naturally", () => {
  assert.equal(birthdayHeadline("Kyra", { kind: "birthday_monthly", months: 1 }), "Kyra is 1 month old today");
  assert.equal(birthdayHeadline("Kyra", { kind: "birthday_monthly", months: 3 }), "Kyra is 3 months old today");
  assert.equal(birthdayHeadline("Kyra", { kind: "birthday_yearly", years: 2 }), "Kyra turns 2 today");
});

// ---- milk window ----

test("milk is expiring from 30 minutes before the discard-by time until it passes", () => {
  const discardBy = new Date("2026-11-19T10:00:00.000Z");
  const at = (offsetMs: number, extra: Partial<Parameters<typeof isMilkExpiringNow>[0]> = {}) =>
    isMilkExpiringNow({ discardBy, location: "fridge", isClosed: false, ...extra }, new Date(discardBy.getTime() - offsetMs));
  assert.equal(at(MILK_EXPIRING_LEAD_MS), true, "exactly 30 minutes left");
  assert.equal(at(MILK_EXPIRING_LEAD_MS + 1), false);
  assert.equal(at(1), true);
  assert.equal(at(0), false, "at expiry");
  assert.equal(at(-MIN), false, "past expiry");
  assert.equal(at(10 * MIN, { isClosed: true }), false, "finished or discarded");
  assert.equal(at(10 * MIN, { location: "freezer" }), false, "freezer stock has no expiry alert");
  assert.equal(at(10 * MIN, { location: null }), true);
});

// ---- the preference gate ----

test("the gate: no row is enabled, master off blocks all, a kind off blocks only that kind", () => {
  const due = new Date("2026-07-15T00:05:00.000Z");
  assert.equal(prefSkipReason(resolvePrefs(null), "birthdayMonthly", due), null);
  assert.equal(prefSkipReason(resolvePrefs({}), "milkExpiring", due), null);
  assert.equal(prefSkipReason(resolvePrefs({ email_enabled: false }), "birthdayYearly", due), "master_off");
  assert.equal(prefSkipReason(resolvePrefs({ birthday_monthly: false }), "birthdayMonthly", due), "kind_off");
  assert.equal(prefSkipReason(resolvePrefs({ birthday_monthly: false }), "birthdayYearly", due), null);
  assert.equal(prefSkipReason(resolvePrefs({ milk_expiring: false }), "milkExpiring", due), "kind_off");
});

test("the settings-saved gate applies to window kinds only, so a date-based kind stays relevant after a save", () => {
  const due = new Date("2026-07-15T00:00:00.000Z");
  const saved = resolvePrefs({ updated_at: "2026-07-15T04:00:00.000Z" });
  assert.equal(prefSkipReason(saved, "appointmentReminders", due), "before_prefs_change");
  assert.equal(prefSkipReason(saved, "birthdayMonthly", due, false), null);
});

// ---- the sender with the new kinds ----

const BABY = "b1";
const BIRTH = "2026-06-15";
const BEFORE_EIGHT = new Date("2026-07-14T16:05:00.000Z"); // 12:05 AM Jul 15 Manila: nothing due yet
const MONTHLY_DUE = new Date("2026-07-15T00:05:00.000Z"); // 8:05 AM Jul 15 Manila

function harness(options: { prefs?: Record<string, PrefsRow | null>; milk?: MilkEntryRow[] } = {}) {
  const log = new Set<string>();
  const sent: string[] = [];
  const state = { milk: options.milk ?? [] };
  const deps: NotifyDeps = {
    listMemberships: async () => [{ userId: "me", babyId: BABY }, { userId: "wife", babyId: BABY }],
    loadBabyData: async (): Promise<BabyData> => ({
      babyId: BABY, babyName: "Kyra", birthDate: BIRTH, appointments: [], medications: [], givenDoses: new Set(), milkEntries: state.milk,
    }),
    loadPrefs: async (userId) => options.prefs?.[userId] ?? null,
    emailOf: async (userId) => `${userId}@example.com`,
    isClaimed: async (key) => log.has(dedupeKey(key)),
    claim: async (key) => { const k = dedupeKey(key); if (log.has(k)) return null; log.add(k); return k; },
    markResult: async () => {},
    send: async (to, message) => { sent.push(`${to}|${message.subject}`); return { ok: true, id: "e" }; },
    pause: async () => {},
    appUrl: "https://app.example.com", utcOffset: OFFSET, timeZone: "Asia/Manila",
  };
  return { deps, log, sent, state };
}

const milkEntry = (id: string, discardBy: Date): MilkEntryRow => ({
  id, milk_type: "breast", milk_state: "thawed", milk_location: null, milk_thaw_method: "fridge",
  discard_by: discardBy.toISOString(), milk_closed_at: null,
});

test("a monthly birthday sends to both parents from 08:00, once, with the baby and milestone in the key", async () => {
  const { deps, sent } = harness();
  assert.equal((await runNotifications({ now: BEFORE_EIGHT, dry: false, deps })).counts.sent, 0, "before 8:00 nothing is due");

  const dry = await runNotifications({ now: MONTHLY_DUE, dry: true, deps });
  const item = dry.items.find((i) => i.kind === "birthday_monthly" && i.outcome === "would_send");
  assert.equal(item?.dedupeKey, "birthday_monthly:b1:1");
  assert.equal(item?.recipients, 2);
  assert.ok(!JSON.stringify(dry).includes("@"));

  const first = await runNotifications({ now: MONTHLY_DUE, dry: false, deps });
  assert.equal(first.counts.sent, 2);
  assert.ok(sent.every((s) => s.endsWith("Kyra is 1 month old today")));
  const later = await runNotifications({ now: new Date(MONTHLY_DUE.getTime() + 5 * 60 * MIN), dry: false, deps });
  assert.equal(later.counts.sent, 0, "a later run on the same day (or a redeploy) never double-sends");
});

test("a preference skip is counted, writes no log row, and the event still sends once the toggle is back on", async () => {
  const off = harness({ prefs: { me: { birthday_monthly: false }, wife: { email_enabled: false } } });
  const report = await runNotifications({ now: MONTHLY_DUE, dry: false, deps: off.deps });
  assert.equal(off.sent.length, 0);
  assert.equal(off.log.size, 0, "no log row for a preference skip");
  assert.ok(report.counts.skippedByPreference >= 2);
  assert.equal(report.counts.failed, 0);

  // The wife turns notifications back on at noon the same day: still relevant, so it sends.
  const on = harness({ prefs: { me: null, wife: { updated_at: "2026-07-15T04:00:00.000Z" } } });
  const afterwards = await runNotifications({ now: new Date("2026-07-15T05:00:00.000Z"), dry: false, deps: on.deps });
  assert.equal(afterwards.counts.sent, 2);
});

test("milk sends once about 30 minutes before discard-by, and an edited discard-by can alert again", async () => {
  const now = new Date("2026-11-19T06:00:00.000Z");
  const first = harness({ milk: [milkEntry("e1", new Date(now.getTime() + 20 * MIN))] });
  const run1 = await runNotifications({ now, dry: false, deps: first.deps });
  const milkItems = run1.items.filter((i) => i.kind === "milk_expiring");
  assert.equal(milkItems.length, 1);
  assert.equal(milkItems[0].dedupeKey, `milk_expiring:e1:${new Date(now.getTime() + 20 * MIN).toISOString()}`);
  assert.equal(run1.counts.sent, 2);

  const repeat = await runNotifications({ now: new Date(now.getTime() + 5 * MIN), dry: false, deps: first.deps });
  assert.equal(repeat.counts.sent, 0, "same discard-by, same key: no second alert");

  first.state.milk = [milkEntry("e1", new Date(now.getTime() + 25 * MIN))];
  const edited = await runNotifications({ now: new Date(now.getTime() + 6 * MIN), dry: false, deps: first.deps });
  assert.equal(edited.counts.sent, 2, "a new discard-by time is a new key");
});

test("the milk email subject names the baby", async () => {
  const now = new Date("2026-11-19T06:00:00.000Z");
  const { deps, sent } = harness({ milk: [milkEntry("e1", new Date(now.getTime() + 20 * MIN))] });
  await runNotifications({ now, dry: false, deps });
  assert.ok(sent.some((s) => s.includes("Kyra: milk needs to be used soon")));
});
