// Fixtures for the layout-overflow harness: deliberately awkward content (long names, notes, every button visible).
import type { QuickLogRecord } from "../../(app)/quickKinds";
import type { MedicationCardData } from "../../(app)/health/MedicationCard";
import type { LogNowData } from "../../(app)/quickLast";

const AGO = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
const AHEAD = (minutes: number) => new Date(Date.now() + minutes * 60_000).toISOString();

export const LOG_NOW: LogNowData = {
  last: { pee: AGO(45), poop: AGO(190), diaper_change: AGO(45), feed: AGO(70), milk: AGO(300) },
  openSleep: { id: "s1", started_at: AGO(80) },
  lastWake: AGO(600),
};

export const QUICK_ROWS: QuickLogRecord[] = [
  { id: "r1", kind: "pee", logged_at: AGO(45), note: "A long note about the diaper that keeps going and going without any spaces: aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", photo_paths: [], diaper_changed: true },
  { id: "r2", kind: "feed", logged_at: AGO(70), note: null, photo_paths: [], milk_link_summary: "Breast milk, leftover" },
  { id: "r3", kind: "diaper_change", logged_at: AGO(200), note: null, photo_paths: [] },
];

const milkRow = (id: string, status: string, events: { kind: string; at: string }[], extra: object = {}) => ({
  id, kind: "milk", logged_at: AGO(120), note: "Left side, 120 mL, shaken well", photo_paths: [],
  milk_type: "breast", milk_state: "warmed", milk_location: null, milk_thaw_method: null,
  milk_status: status, discard_by: AHEAD(95), milk_closed_at: null, milk_closed_reason: null, milk_events: events, ...extra,
}) as unknown as QuickLogRecord;

export const MILK_ROWS: QuickLogRecord[] = [
  milkRow("m1", "warmed", [{ kind: "pumped", at: AGO(120) }, { kind: "warmed", at: AGO(30) }]),
  milkRow("m2", "finished", [{ kind: "pumped", at: AGO(300) }, { kind: "finished", at: AGO(200) }], { milk_closed_at: AGO(200), milk_closed_reason: "finished" }),
];

export const MILK_ITEMS = [
  {
    id: "w1", type: "breast" as const, events: [{ kind: "pumped", at: AGO(120) }, { kind: "warmed", at: AGO(30) }],
    discardBy: AHEAD(95), useByLabel: "Nov 20", clockText: "Pumped 1:07 PM", note: "Left side, 120 mL", photoUrls: [],
  },
  {
    id: "w2", type: "formula" as const, events: [{ kind: "pumped", at: AGO(30) }],
    discardBy: AHEAD(30), useByLabel: "Nov 20", clockText: "Prepared 1:30 PM", note: null, photoUrls: [],
  },
];

export const MEDICATIONS: MedicationCardData[] = [
  { id: "med1", name: "Vitamin D drops with a rather long product name", dose: "2.5 mL", times: ["08:00", "20:00"], start_date: "2026-11-01", end_date: "2026-12-01", notes: "With food, shake well before use", active: true, photo_paths: [], email_reminder: true },
  { id: "med2", name: "Legacy", dose: null, times: ["1"], start_date: "2026-11-01", end_date: null, notes: null, active: true, photo_paths: [], email_reminder: true },
];
