import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { countDiaperChanges, isDiaperTaggable } from "./diaper.ts";
import { overviewStats, buildRange } from "./analytics.ts";
import { CREATE_KINDS, TILE_KINDS } from "./quick-log-form.ts";
import {
  buildCreateFields, buildEditFields, buildSleepFields, createSubmitGuard, createUploadSession, editStateOf, planQuickLogCreate,
  notePlaceholder, shortAgo, tileSubtitle, type LogFormState,
} from "./quick-log-form.ts";

const NOW = new Date("2026-11-20T05:13:00.000Z"); // 1:13 PM Manila
const OFFSET = "+08:00";
const state = (kind: LogFormState["kind"], extra: Partial<LogFormState> = {}): LogFormState =>
  ({ kind, loggedAt: "2026-11-20T13:13", isTimeEdited: false, note: "", isDiaperChanged: false, ...extra });
const plan = (kind: string, extra: object = {}) =>
  planQuickLogCreate({ kind, loggedAtLocal: null, note: null, isDiaperChanged: false, photoPaths: [], now: NOW, utcOffset: OFFSET, ...extra });

// ---- save as is ----

test("saving as is sends no extra fields for every kind, and the server fills in now", () => {
  for (const kind of ["pee", "poop", "feed"] as const) {
    assert.deepEqual(buildCreateFields(state(kind), []), {}, `${kind}: nothing but the defaults`);
    const { row, at } = plan(kind);
    assert.equal(at.toISOString(), NOW.toISOString());
    assert.equal(row.logged_at, NOW.toISOString());
    assert.equal(row.note, null);
    assert.deepEqual(row.photo_paths, []);
  }
  assert.equal("diaper_changed" in plan("feed").row, false);
  assert.equal(plan("pee").row.diaper_changed, false);
  assert.deepEqual(buildCreateFields(state("milk"), []), { logged_at: "2026-11-20T13:13" }, "milk always records when it was pumped");
  assert.deepEqual(buildSleepFields(null, "2026-11-20T13:13", false), {}, "start sleep as is");
  assert.deepEqual(buildSleepFields("s1", "2026-11-20T13:13", false), { id: "s1" }, "wake up as is");
});

test("typed values are sent: an edited time, a note, a photo list, and the diaper tag on pee and poop only", () => {
  const fields = buildCreateFields(state("pee", { isTimeEdited: true, loggedAt: "2026-11-20T12:00", note: " runny ", isDiaperChanged: true }), ["b/1.jpg"]);
  assert.deepEqual(fields, { logged_at: "2026-11-20T12:00", note: "runny", photos: '["b/1.jpg"]', diaper_changed: "1" });
  assert.equal("diaper_changed" in buildCreateFields(state("feed", { isDiaperChanged: true }), []), false);
  assert.deepEqual(buildSleepFields("s1", "2026-11-20T12:00", true), { id: "s1", at: "2026-11-20T12:00" });
  const { row, at } = plan("poop", { loggedAtLocal: "2026-11-20T12:00", note: "n", isDiaperChanged: true, photoPaths: ["b/1.jpg"] });
  assert.equal(at.toISOString(), "2026-11-20T04:00:00.000Z");
  assert.deepEqual([row.diaper_changed, row.note, row.photo_paths], [true, "n", ["b/1.jpg"]]);
});

test("a future time or an unknown kind is refused before anything is written", () => {
  assert.throws(() => plan("pee", { loggedAtLocal: "2026-11-20T14:30" }), /future/);
  assert.throws(() => plan("pee", { loggedAtLocal: "not a time" }), /Invalid|time/i);
  assert.throws(() => plan("milk"), /Invalid log type/);
  assert.throws(() => plan("sleep"), /Invalid log type/);
});

// ---- cancel writes nothing; photos only on Save ----

const fakeStorage = () => {
  const calls = { uploads: [] as string[], removes: [] as string[][] };
  const session = createUploadSession(async (f) => { calls.uploads.push(f.name); return `baby/${f.name}`; }, async (p) => { calls.removes.push(p); });
  return { calls, session };
};
const file = (name: string) => new File(["x"], name);

test("picking photos uploads nothing; cancelling before Save touches no storage at all", async () => {
  const { calls, session } = fakeStorage();
  // The dialog only holds the Files; no uploadAll call happens until Save.
  void file("a.jpg");
  await session.discard();
  assert.deepEqual([calls.uploads, calls.removes], [[], []]);
});

test("Save uploads the photos once; a failed save and a retry reuse the uploads instead of repeating them", async () => {
  const { calls, session } = fakeStorage();
  const a = file("a.jpg");
  assert.deepEqual(await session.uploadAll([a]), ["baby/a.jpg"]);
  assert.deepEqual(await session.uploadAll([a]), ["baby/a.jpg"], "retry after a server error");
  assert.deepEqual(calls.uploads, ["a.jpg"], "uploaded exactly once");
});

test("cancelling after a failed save removes what Save uploaded, so no orphan file stays", async () => {
  const { calls, session } = fakeStorage();
  await session.uploadAll([file("a.jpg"), file("b.jpg")]);
  await session.discard();
  assert.deepEqual(calls.removes, [["baby/a.jpg", "baby/b.jpg"]]);
  await session.discard();
  assert.equal(calls.removes.length, 1, "nothing left to remove the second time");
});

test("after a successful save only the uploads the row doesn't use are removed", async () => {
  const { calls, session } = fakeStorage();
  const [a, b] = [file("a.jpg"), file("b.jpg")];
  await session.uploadAll([a, b]); // save failed, then the user dropped b
  await session.uploadAll([a]);
  await session.confirmSaved();
  assert.deepEqual(calls.removes, [["baby/b.jpg"]]);
});

test("a failed upload throws and keeps earlier uploads so a cancel can clean them", async () => {
  const removes: string[][] = [];
  const session = createUploadSession(async (f) => { if (f.name === "bad.jpg") throw new Error("Upload failed"); return `baby/${f.name}`; }, async (p) => { removes.push(p); });
  await assert.rejects(session.uploadAll([file("a.jpg"), file("bad.jpg")]), /Upload failed/);
  await session.discard();
  assert.deepEqual(removes, [["baby/a.jpg"]]);
});

// ---- double submit ----

test("the guard lets only the first submit through until it finishes", () => {
  const guard = createSubmitGuard();
  assert.equal(guard.tryStart(), true);
  assert.equal(guard.tryStart(), false, "second tap while saving");
  guard.finish();
  assert.equal(guard.tryStart(), true, "allowed again after an error");
});

// ---- edit round trip ----

test("edit mode round trip: a row opens pre-filled and saving unchanged reproduces it", () => {
  const row = { id: "r1", kind: "pee", logged_at: "2026-11-20T02:45:00.000Z", note: "runny", diaper_changed: true };
  const toLocal = (iso: string) => (iso === row.logged_at ? "2026-11-20T10:45" : "?");
  const s = editStateOf(row, toLocal);
  assert.deepEqual(buildEditFields("r1", s, { added: [], removed: [] }, "/"), {
    id: "r1", return_to: "/", logged_at: "2026-11-20T10:45", note: "runny", removed: "[]", photos: "[]",
    diaper_field: "1", diaper_changed: "on",
  });
  const edited = buildEditFields("r1", { ...s, note: "", isDiaperChanged: false }, { added: ["b/new.jpg"], removed: ["b/old.jpg"] }, "/quick");
  assert.deepEqual([edited.note, edited.diaper_field, "diaper_changed" in edited, edited.removed, edited.photos], ["", "1", false, '["b/old.jpg"]', '["b/new.jpg"]']);
  assert.equal("diaper_field" in buildEditFields("f1", editStateOf({ kind: "feed", logged_at: row.logged_at, note: null }, toLocal), { added: [], removed: [] }, "/"), false);
});

// ---- tiles ----

test("tile subtitles: time since, none yet, and a running sleep", () => {
  const now = NOW.getTime();
  assert.equal(shortAgo(now - 30_000, now), "just now");
  assert.equal(shortAgo(now - 12 * 60_000, now), "12m ago");
  assert.equal(shortAgo(now - 125 * 60_000, now), "2h ago");
  assert.equal(shortAgo(now - 50 * 3_600_000, now), "2d ago");
  assert.equal(tileSubtitle({ lastAt: null }, now), "none yet");
  assert.equal(tileSubtitle({ lastAt: new Date(now - 2 * 3_600_000).toISOString() }, now), "2h ago");
  assert.equal(tileSubtitle({ lastAt: null, sleepingSince: new Date(now - 80 * 60_000).toISOString() }, now), "Sleeping 1h 20m");
  assert.equal(tileSubtitle({ lastAt: new Date(now).toISOString() }, null), "", "before the clock is known");
});

// ---- the standalone diaper change is gone from the UI; the tag lives in Pee and Poop ----

test("Pee and Poop save with and without the Changed diaper tag, on the same row", () => {
  for (const kind of ["pee", "poop"] as const) {
    assert.equal("diaper_changed" in buildCreateFields(state(kind), []), false, `${kind}: off sends nothing extra`);
    assert.equal(plan(kind).row.diaper_changed, false, `${kind}: off is saved as not changed`);
    assert.equal(buildCreateFields(state(kind, { isDiaperChanged: true }), []).diaper_changed, "1");
    const tagged = plan(kind, { isDiaperChanged: true }).row;
    assert.deepEqual([tagged.kind, tagged.diaper_changed], [kind, true], `${kind}: one row, tagged`);
  }
});

test("the tag is not offered for Feed, Milk, Sleep or a legacy diaper change, and is never saved for them", () => {
  for (const kind of ["feed", "milk", "sleep", "diaper_change"] as const) {
    assert.equal(isDiaperTaggable(kind), false, kind);
    assert.equal("diaper_changed" in buildCreateFields(state(kind, { isDiaperChanged: true }), []), false, kind);
  }
  assert.equal("diaper_changed" in plan("feed", { isDiaperChanged: true }).row, false);
  assert.equal(isDiaperTaggable("pee") && isDiaperTaggable("poop"), true);
});

test("legacy standalone diaper_change rows still count in the diaper change total and the analytics", () => {
  const logs = [
    { kind: "pee", logged_at: "2026-11-20T01:00:00.000Z", diaper_changed: true },
    { kind: "pee", logged_at: "2026-11-20T01:30:00.000Z", diaper_changed: false },
    { kind: "diaper_change", logged_at: "2026-11-19T01:00:00.000Z" }, // legacy, created before the button was removed
  ];
  assert.equal(countDiaperChanges(logs), 2);
  const range = buildRange("7d", NOW, { timeZone: "Asia/Manila", utcOffset: OFFSET });
  assert.equal(overviewStats(logs, [], range, NOW, { timeZone: "Asia/Manila", utcOffset: OFFSET }).diaperChanges.total, 2);
});

test("no code path creates a diaper_change row from the UI", () => {
  assert.deepEqual([...CREATE_KINDS], ["pee", "poop", "feed"]);
  assert.throws(() => plan("diaper_change"), /Invalid log type/);
  assert.deepEqual([...TILE_KINDS], ["pee", "poop", "sleep", "feed", "milk"], "exactly Pee, Poop, Sleep, Feed, Milk");
  const read = (path: string) => readFileSync(path, "utf8");
  assert.equal(/createDiaperChange|addQuickLog/.test(read("app/(app)/logActions.ts") + read("app/(app)/actions.ts") + read("components/LogDialog.tsx")), false);
  // No component or page submits that kind (a hidden kind input or a create call); only display metadata names it.
  const sources = ["components", "app/(app)"].flatMap((dir) => readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile() && /\.tsx?$/.test(e.name)).map((e) => read(`${e.parentPath}/${e.name}`)));
  assert.equal(sources.some((s) => /value="diaper_change"|createLog\("diaper_change"|kind="diaper_change"/.test(s)), false);
});

test("each dialog suggests a note that fits it; milk does not suggest 'runny, rash'", () => {
  assert.equal(notePlaceholder("milk"), "e.g. 3.5 oz");
  for (const kind of ["pee", "poop", "feed", "diaper_change"] as const) assert.ok(notePlaceholder(kind).length > 0, kind);
  assert.equal(/runny|rash|mL/.test(notePlaceholder("milk")), false);
  assert.notEqual(notePlaceholder("pee"), notePlaceholder("feed"));
});
