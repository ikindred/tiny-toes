import { test } from "node:test";
import assert from "node:assert/strict";
import {
  appointmentReminders, dedupeKey, doseInstantsInWindow, isInWindow, leadPhrase, localDateOf, makeWindow, shiftWindow,
  type MedicationSchedule,
} from "./windows.ts";
import {
  DEFAULT_PREFS, parsePrefsForm, prefSkipReason, resolvePrefs, leadPresetIdFor, type PrefsRow,
} from "./prefs.ts";
import { isCronAuthorized } from "./cron-auth.ts";
import { runNotifications, type NotifyDeps } from "./dispatch.ts";
import type { BabyData } from "./registry.ts";

const OFFSET = "+08:00";
const NOW = new Date("2026-11-19T06:00:00.000Z"); // 2:00 PM Asia/Manila
const iso = (offsetMin: number) => new Date(NOW.getTime() + offsetMin * 60_000).toISOString();

// ---- window and lead-time math ----

test("makeWindow looks back 15 minutes; (from, to] excludes the start and includes the end", () => {
  const window = makeWindow(NOW);
  assert.equal(window.from.toISOString(), iso(-15));
  assert.equal(isInWindow(new Date(iso(-15)), window), false);
  assert.equal(isInWindow(new Date(iso(-14)), window), true);
  assert.equal(isInWindow(NOW, window), true);
  assert.equal(isInWindow(new Date(iso(1)), window), false);
  assert.equal(shiftWindow(window, -30 * 60_000).to.toISOString(), iso(-30));
});

test("appointment reminders fire at each lead time, once, only inside the window", () => {
  const window = makeWindow(NOW);
  const tomorrow = new Date(iso(24 * 60));
  assert.deepEqual(appointmentReminders(tomorrow, [1440, 60], window).map((r) => r.leadMinutes), [1440]);
  const inAnHour = new Date(iso(60));
  assert.deepEqual(appointmentReminders(inAnHour, [1440, 60], window).map((r) => r.leadMinutes), [60]);
  assert.deepEqual(appointmentReminders(inAnHour, [60, 60, 0, -5], window).length, 1);
  assert.deepEqual(appointmentReminders(new Date(iso(300)), [1440, 60], window), []);
});

test("leadPhrase reads naturally", () => {
  assert.equal(leadPhrase(1440), "in 1 day");
  assert.equal(leadPhrase(2880), "in 2 days");
  assert.equal(leadPhrase(60), "in 1 hour");
  assert.equal(leadPhrase(120), "in 2 hours");
  assert.equal(leadPhrase(15), "in 15 minutes");
});

// ---- medication doses ----

const med = (overrides: Partial<MedicationSchedule> = {}): MedicationSchedule =>
  ({ times: ["14:00", "20:00"], startDate: "2026-11-01", endDate: null, isActive: true, ...overrides });

test("a dose due at 2:00 PM Manila is found in the window ending at 2:00 PM, and not once the lookback has passed", () => {
  const first = doseInstantsInWindow(med(), makeWindow(NOW), OFFSET);
  assert.deepEqual(first.map((d) => [d.date, d.time]), [["2026-11-19", "14:00"]]);
  const muchLater = doseInstantsInWindow(med(), makeWindow(new Date(iso(20))), OFFSET);
  assert.deepEqual(muchLater, []);
});

test("inactive, ended and not-yet-started medications produce no doses", () => {
  const window = makeWindow(NOW);
  assert.deepEqual(doseInstantsInWindow(med({ isActive: false }), window, OFFSET), []);
  assert.deepEqual(doseInstantsInWindow(med({ endDate: "2026-11-18" }), window, OFFSET), []);
  assert.deepEqual(doseInstantsInWindow(med({ startDate: "2026-11-20" }), window, OFFSET), []);
  assert.equal(doseInstantsInWindow(med({ endDate: "2026-11-19" }), window, OFFSET).length, 1);
});

test("the Manila day boundary is respected (11:59 PM and midnight doses)", () => {
  // 11:50 PM Nov 18 to 12:05 AM Nov 19, Manila
  const window = { from: new Date("2026-11-18T15:50:00.000Z"), to: new Date("2026-11-18T16:05:00.000Z") };
  const doses = doseInstantsInWindow(med({ times: ["23:59", "00:00", "00:10"] }), window, OFFSET);
  assert.deepEqual(doses.map((d) => `${d.date} ${d.time}`), ["2026-11-18 23:59", "2026-11-19 00:00"]);
  assert.equal(localDateOf(new Date("2026-11-18T16:00:00.000Z"), OFFSET), "2026-11-19");
});

test("malformed dose times are ignored", () => {
  assert.deepEqual(doseInstantsInWindow(med({ times: ["8am", "25:00", "14:61", "14:00"] }), makeWindow(NOW), OFFSET).length, 1);
});

test("dedupeKey is equal for the same recipient, kind, item and time, and differs otherwise", () => {
  const key = { userId: "u1", kind: "medication_due", refId: "m1", scheduledFor: NOW };
  assert.equal(dedupeKey(key), dedupeKey({ ...key, scheduledFor: new Date(NOW) }));
  assert.notEqual(dedupeKey(key), dedupeKey({ ...key, userId: "u2" }));
  assert.notEqual(dedupeKey(key), dedupeKey({ ...key, kind: "missed_medication" }));
  assert.notEqual(dedupeKey(key), dedupeKey({ ...key, scheduledFor: new Date(iso(1)) }));
});

// ---- prefs ----

test("a missing row, or missing fields, resolve to all-on defaults", () => {
  assert.deepEqual(resolvePrefs(null), DEFAULT_PREFS);
  assert.deepEqual(resolvePrefs({}).appointmentLeadMinutes, [1440, 60]);
  assert.equal(resolvePrefs({}).missedMedDelayMinutes, 30);
  assert.equal(resolvePrefs({ missed_med_delay_minutes: 60 }).missedMedDelayMinutes, 60);
});

test("master off and kind off skip; on sends; settings saved after the due time skip it (no backlog)", () => {
  const due = NOW;
  assert.equal(prefSkipReason(resolvePrefs({ email_enabled: false }), "medicationReminders", due), "master_off");
  assert.equal(prefSkipReason(resolvePrefs({ medication_reminders: false }), "medicationReminders", due), "kind_off");
  assert.equal(prefSkipReason(resolvePrefs({ medication_reminders: false }), "appointmentReminders", due), null);
  assert.equal(prefSkipReason(resolvePrefs(null), "medicationReminders", due), null);
  const savedLater: PrefsRow = { updated_at: iso(5) };
  assert.equal(prefSkipReason(resolvePrefs(savedLater), "medicationReminders", due), "before_prefs_change");
  assert.equal(prefSkipReason(resolvePrefs({ updated_at: iso(-5) }), "medicationReminders", due), null);
});

test("parsePrefsForm validates selects and treats absent switches as off", () => {
  const form = (entries: Record<string, string>) => (name: string) => entries[name] ?? null;
  const ok = parsePrefsForm(form({ email_enabled: "on", appointment_reminders: "on", lead_preset: "day", missed_delay: "60" }));
  assert.deepEqual(ok, {
    email_enabled: true, appointment_reminders: true, medication_reminders: false, missed_med_alerts: false,
    birthday_monthly: false, birthday_yearly: false, milk_expiring: false,
    appointment_lead_minutes: [1440], missed_med_delay_minutes: 60,
  });
  assert.throws(() => parsePrefsForm(form({ lead_preset: "weekly", missed_delay: "30" })), /appointments/);
  assert.throws(() => parsePrefsForm(form({ lead_preset: "day", missed_delay: "7" })), /missed-medication/);
  assert.equal(leadPresetIdFor([60, 1440]), "day-hour");
  assert.equal(leadPresetIdFor([999]), "day-hour");
});

// ---- cron auth ----

test("the cron route only accepts the exact bearer secret", () => {
  assert.equal(isCronAuthorized("Bearer s3cret", "s3cret"), true);
  assert.equal(isCronAuthorized("Bearer s3cret ", "s3cret"), false);
  assert.equal(isCronAuthorized("Bearer wrong", "s3cret"), false);
  assert.equal(isCronAuthorized("s3cret", "s3cret"), false);
  assert.equal(isCronAuthorized("bearer s3cret", "s3cret"), false);
  assert.equal(isCronAuthorized(null, "s3cret"), false);
  assert.equal(isCronAuthorized("Bearer ", "s3cret"), false);
  assert.equal(isCronAuthorized("Bearer anything", undefined), false);
  assert.equal(isCronAuthorized("Bearer anything", ""), false);
});

// ---- the sender core, with fakes ----

const BABY = "b1";
const baby = (overrides: Partial<BabyData> = {}): BabyData => ({
  babyId: BABY, babyName: "Kyra", birthDate: null, milkEntries: [],
  appointments: [{ id: "a1", title: "Checkup", starts_at: iso(60), location: "Clinic" }],
  medications: [], givenDoses: new Set(), ...overrides,
});

function fakeDeps(options: {
  data?: BabyData; prefs?: Record<string, PrefsRow | null>; failFor?: string[]; log?: Map<string, { id: string; status: string }>;
} = {}) {
  const log = options.log ?? new Map<string, { id: string; status: string }>();
  const sent: { to: string; subject: string }[] = [];
  const emails: Record<string, string> = { me: "me@example.com", wife: "wife@example.com" };
  const calls = { claim: 0 };
  const deps: NotifyDeps = {
    listMemberships: async () => [{ userId: "me", babyId: BABY }, { userId: "wife", babyId: BABY }],
    loadBabyData: async () => options.data ?? baby(),
    loadPrefs: async (userId) => options.prefs?.[userId] ?? null,
    emailOf: async (userId) => emails[userId] ?? null,
    isClaimed: async (key) => log.has(dedupeKey(key)),
    claim: async (key) => {
      calls.claim++;
      const k = dedupeKey(key);
      const existing = log.get(k);
      if (existing && existing.status !== "failed") return null;
      const row = existing ?? { id: `log-${log.size + 1}`, status: "claimed" };
      row.status = "claimed";
      log.set(k, row);
      return row.id;
    },
    markResult: async (id, result) => { for (const row of log.values()) if (row.id === id) row.status = result.status; },
    send: async (to, message) => {
      if (options.failFor?.includes(to)) return { ok: false, error: "Resend said no" };
      sent.push({ to, subject: message.subject });
      return { ok: true, id: "e1" };
    },
    pause: async () => {},
    appUrl: "https://app.example.com", utcOffset: OFFSET, timeZone: "Asia/Manila",
  };
  return { deps, sent, log, calls };
}

test("both parents get the appointment email; a second run sends nothing new (B2, B4)", async () => {
  const { deps, sent } = fakeDeps();
  const first = await runNotifications({ now: NOW, dry: false, deps });
  assert.equal(first.counts.sent, 2);
  assert.deepEqual(sent.map((m) => m.to).sort(), ["me@example.com", "wife@example.com"]);
  assert.match(sent[0].subject, /Checkup in 1 hour/);
  const second = await runNotifications({ now: NOW, dry: false, deps });
  assert.equal(second.counts.sent, 0);
  assert.equal(sent.length, 2);
  assert.ok(second.items.every((e) => e.reason === "already_sent" || e.outcome === "skipped"));
});

test("dry run lists what would be sent with masked recipients, and neither sends nor logs (B1)", async () => {
  const { deps, sent, log, calls } = fakeDeps();
  const report = await runNotifications({ now: NOW, dry: true, deps });
  assert.equal(report.counts.wouldSend, 2);
  assert.equal(sent.length, 0);
  assert.equal(log.size, 0);
  assert.equal(calls.claim, 0);
  assert.ok(!JSON.stringify(report).includes("@"), "a dry report never contains an email address");
  assert.deepEqual(report.items.map((i) => i.recipients), [2], "two recipients grouped into one item");
});

test("a dose already marked Given produces no due and no missed email (B3)", async () => {
  const data = baby({
    appointments: [],
    medications: [{ id: "m1", name: "Vitamin D", dose: "1 mL", times: ["14:00"], start_date: "2026-11-01", end_date: null, active: true }],
    givenDoses: new Set(["m1|2026-11-19|14:00"]),
  });
  const { deps, sent } = fakeDeps({ data });
  const report = await runNotifications({ now: NOW, dry: false, deps });
  assert.equal(sent.length, 0);
  assert.ok(report.items.some((e) => e.reason === "already_given"));
  const later = await runNotifications({ now: new Date(iso(30)), dry: false, deps: fakeDeps({ data }).deps });
  assert.equal(later.counts.sent, 0, "missed alert is also skipped once Given");
});

test("an ungiven dose emails at the due time, then a missed alert after the member's delay", async () => {
  const data = baby({
    appointments: [],
    medications: [{ id: "m1", name: "Vitamin D", dose: null, times: ["14:00"], start_date: "2026-11-01", end_date: null, active: true }],
  });
  const { deps, sent } = fakeDeps({ data });
  await runNotifications({ now: NOW, dry: false, deps });
  assert.ok(sent.every((m) => /Vitamin D is due at 2:00 PM/.test(m.subject)));
  const before = sent.length;
  await runNotifications({ now: new Date(iso(30)), dry: false, deps });
  assert.equal(sent.length - before, 2);
  assert.ok(sent.slice(before).every((m) => /isn't marked as given/.test(m.subject)));
});

test("master off and a kind off stop those emails, per member (B5)", async () => {
  const { deps, sent } = fakeDeps({ prefs: { wife: { email_enabled: false }, me: { appointment_reminders: false } } });
  const report = await runNotifications({ now: NOW, dry: false, deps });
  assert.equal(sent.length, 0);
  assert.ok(report.items.some((e) => e.reason === "master_off"));
  assert.ok(report.items.some((e) => e.reason === "kind_off"));
});

test("turning a switch back on does not send events that were due before the change (B5)", async () => {
  const { deps, sent } = fakeDeps({ prefs: { me: { updated_at: iso(2) }, wife: { updated_at: iso(2) } } });
  const report = await runNotifications({ now: NOW, dry: false, deps });
  assert.equal(sent.length, 0);
  assert.ok(report.items.some((e) => e.reason === "before_prefs_change"));
});

test("a failed send is recorded and the batch continues; the failure is retried on the next run", async () => {
  const { deps, sent, log } = fakeDeps({ failFor: ["me@example.com"] });
  const first = await runNotifications({ now: NOW, dry: false, deps });
  assert.equal(first.counts.failed, 1);
  assert.equal(first.counts.sent, 1);
  assert.deepEqual(sent.map((m) => m.to), ["wife@example.com"]);
  assert.ok([...log.values()].some((row) => row.status === "failed"));
  const retryDeps = { ...deps, send: async (to: string) => { sent.push({ to, subject: "retry" }); return { ok: true as const, id: "e2" }; } };
  const second = await runNotifications({ now: NOW, dry: false, deps: retryDeps });
  assert.equal(second.counts.sent, 1);
  assert.equal(sent.at(-1)?.to, "me@example.com");
});

test("a member whose data fails to load is reported and does not stop the others", async () => {
  const { deps, sent } = fakeDeps();
  const flaky: NotifyDeps = { ...deps, loadPrefs: async (userId) => { if (userId === "me") throw new Error("db down"); return null; } };
  const report = await runNotifications({ now: NOW, dry: false, deps: flaky });
  assert.equal(report.counts.failed, 1);
  assert.deepEqual(sent.map((m) => m.to), ["wife@example.com"]);
});
