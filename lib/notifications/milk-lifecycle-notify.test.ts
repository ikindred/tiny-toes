import { test } from "node:test";
import assert from "node:assert/strict";
import { runNotifications, type NotifyDeps } from "./dispatch.ts";
import { dedupeKey } from "./windows.ts";
import type { BabyData, MilkEntryRow } from "./registry.ts";
import { cacheColumns, deriveBatch, type LifecycleEvent, type MilkEventKind } from "../milk-lifecycle.ts";

const MIN = 60_000;
const BABY = "b1";
const PUMP = new Date("2026-11-19T02:45:00.000Z"); // 10:45 AM Manila; room deadline 2:45 PM (06:45Z)
const at = (offsetMs: number) => new Date(PUMP.getTime() + offsetMs);
const ev = (kind: MilkEventKind, offsetMs: number): LifecycleEvent => ({ kind, at: at(offsetMs) });

/** The row the notification code reads: exactly the cached columns the lifecycle writes with every event. */
function entryFor(id: string, events: LifecycleEvent[], type: "breast" | "formula" = "breast"): MilkEntryRow {
  const cols = cacheColumns(deriveBatch(type, events));
  return {
    id, milk_type: type, milk_state: cols.state, milk_location: cols.location, milk_thaw_method: cols.thaw_method,
    discard_by: cols.discard_by, milk_closed_at: cols.closed_at,
  };
}

function harness(entries: () => MilkEntryRow[]) {
  const log = new Set<string>();
  const sent: string[] = [];
  const deps: NotifyDeps = {
    listMemberships: async () => [{ userId: "me", babyId: BABY }],
    loadBabyData: async (): Promise<BabyData> => ({
      babyId: BABY, babyName: "Kyra", birthDate: null, appointments: [], medications: [], givenDoses: new Set(), milkEntries: entries(),
    }),
    loadPrefs: async () => null,
    emailOf: async () => "me@example.com",
    isClaimed: async (key) => log.has(dedupeKey(key)),
    claim: async (key) => { const k = dedupeKey(key); if (log.has(k)) return null; log.add(k); return k; },
    markResult: async () => {},
    send: async (_to, message) => { sent.push(message.subject); return { ok: true, id: "e" }; },
    pause: async () => {},
    appUrl: "https://app.example.com", utcOffset: "+08:00", timeZone: "Asia/Manila",
  };
  const milkItems = (report: Awaited<ReturnType<typeof runNotifications>>) => report.items.filter((i) => i.kind === "milk_expiring" && i.outcome === "would_send");
  return { deps, log, sent, milkItems };
}

const run = (h: ReturnType<typeof harness>, now: Date, dry = false) => runNotifications({ now, dry, deps: h.deps });

test("milk_expiring alerts 30 minutes before the CURRENT discard-by, once", async () => {
  const h = harness(() => [entryFor("m1", [ev("pumped", 0)])]);
  assert.equal((await run(h, at(3 * 60 * MIN))).counts.sent, 0, "3 hours in: not yet within 30 minutes");
  const first = await run(h, at(3 * 60 * MIN + 35 * MIN));
  assert.equal(first.counts.sent, 1);
  assert.equal((await run(h, at(3 * 60 * MIN + 40 * MIN))).counts.sent, 0, "same deadline, same key: no repeat");
});

test("recording leftover can only move the deadline earlier, and that new deadline alerts once", async () => {
  let events = [ev("pumped", 0)];
  const h = harness(() => [entryFor("m1", events)]);
  const twentyBefore = at(3 * 60 * MIN - 20 * MIN); // 20 minutes before a 3h deadline
  assert.equal((await run(h, twentyBefore)).counts.sent, 0, "the room deadline is 4h, still far away");

  events = [ev("pumped", 0), ev("leftover", 60 * MIN)]; // leftover + 2h = 3h, earlier than 4h
  const dry = await run(h, twentyBefore, true);
  assert.equal(dry.items.find((i) => i.outcome === "would_send")?.dedupeKey, `milk_expiring:m1:${at(3 * 60 * MIN).toISOString()}`);
  assert.equal((await run(h, twentyBefore)).counts.sent, 1, "alerts for the new deadline");
  assert.equal((await run(h, at(3 * 60 * MIN - 10 * MIN))).counts.sent, 0, "same deadline, same key: once only");
  assert.equal((await run(h, at(3 * 60 * MIN + 35 * MIN))).counts.sent, 0, "past the new deadline: expired, no alert");
});

test("warming moves the deadline earlier and that new deadline alerts", async () => {
  const events = [ev("pumped", 0), ev("warmed", 60 * MIN)]; // warmed + 2h = pumped + 3h
  const h = harness(() => [entryFor("m1", events)]);
  const report = await run(h, at(150 * MIN + 10 * MIN), true);
  assert.equal(report.items.filter((i) => i.kind === "milk_expiring" && i.outcome === "would_send").length, 1);
});

test("finished and discarded batches never alert, even inside the 30-minute window", async () => {
  for (const kind of ["finished", "discarded"] as const) {
    const h = harness(() => [entryFor("m1", [ev("pumped", 0), ev(kind, 60 * MIN)])]);
    const report = await run(h, at(3 * 60 * MIN + 35 * MIN));
    assert.equal(report.counts.sent, 0, kind);
    assert.equal(h.milkItems(report).length, 0, kind);
  }
});

test("an expired batch never alerts", async () => {
  const h = harness(() => [entryFor("m1", [ev("pumped", 0)])]);
  assert.equal((await run(h, at(4 * 60 * MIN))).counts.sent, 0, "exactly at expiry");
  assert.equal((await run(h, at(5 * 60 * MIN))).counts.sent, 0, "after expiry");
});

test("freezer milk is skipped, while thawed milk (no freezer location) is not", async () => {
  const frozen = [ev("pumped", 0), ev("moved_freezer", 60 * MIN)];
  const frozenEntry = entryFor("f1", frozen);
  assert.equal(frozenEntry.milk_location, "freezer");
  const nearExpiry = new Date(new Date(frozenEntry.discard_by).getTime() - 20 * MIN);
  assert.equal((await run(harness(() => [frozenEntry]), nearExpiry)).counts.sent, 0, "frozen milk, even 20 minutes from its 6 months");

  const thawed = [ev("pumped", 0), ev("moved_freezer", 60 * MIN), ev("thawed_room", 2 * 60 * MIN)]; // thaw + 2h
  const thawedEntry = entryFor("t1", thawed);
  assert.equal(thawedEntry.milk_location, null);
  assert.equal((await run(harness(() => [thawedEntry]), new Date(new Date(thawedEntry.discard_by).getTime() - 20 * MIN))).counts.sent, 1);
});

test("an undone step restores the earlier deadline, and the earlier key is not re-sent", async () => {
  const withLeftover = [ev("pumped", 0), ev("leftover", 30 * MIN)];
  const h = harness(() => [entryFor("m1", withLeftover.slice(0, withLeftover.length - 1))]);
  assert.equal((await run(h, at(3 * 60 * MIN + 35 * MIN))).counts.sent, 1, "back to the pumped deadline");
  assert.equal((await run(h, at(3 * 60 * MIN + 40 * MIN))).counts.sent, 0);
});
