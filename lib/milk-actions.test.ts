import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  actionHint, confirmFor, DISCARD_GOOD_QUESTION, FINISH_QUESTION, groupActions, isTimelineOpenByDefault, timelineItems, undoQuestion, whenText,
} from "./milk-actions.ts";
import { allowedNext, deriveBatch, MILK_ACTION_LABEL, type LifecycleEvent, type MilkEventKind } from "./milk-lifecycle.ts";
import { DISCARD_AFTER_MS, type MilkType } from "./milk.ts";

const OFFSET = "+08:00";
const at = (local: string) => new Date(`${local}:00+08:00`);
const NOW = at("2026-11-20T21:30");
const ev = (kind: MilkEventKind, local: string): LifecycleEvent => ({ kind, at: at(local) });

const STATES: Record<string, LifecycleEvent[]> = {
  room: [ev("pumped", "2026-11-20T20:00")],
  fridge: [ev("pumped", "2026-11-20T20:00"), ev("moved_fridge", "2026-11-20T20:00")],
  freezer: [ev("pumped", "2026-11-20T20:00"), ev("moved_freezer", "2026-11-20T20:00")],
  thawed_fridge: [ev("pumped", "2026-11-20T08:00"), ev("moved_freezer", "2026-11-20T08:00"), ev("thawed_fridge", "2026-11-20T20:00")],
  warmed: [ev("pumped", "2026-11-20T20:00"), ev("warmed", "2026-11-20T21:00")],
  leftover: [ev("pumped", "2026-11-20T20:00"), ev("leftover", "2026-11-20T21:00")],
};
const kindsFor = (state: string, type: MilkType = "breast") =>
  groupActions(allowedNext(type, deriveBatch(type, STATES[state], OFFSET), NOW), type).flatMap((g) => g.actions.map((a) => a.kind));

// ---- only valid actions, from the lifecycle ----

test("each state offers exactly the steps the lifecycle allows, in Store, Feed, Done order", () => {
  assert.deepEqual(kindsFor("room"), ["moved_fridge", "moved_freezer", "warmed", "leftover", "finished", "discarded"]);
  assert.deepEqual(kindsFor("fridge"), ["moved_freezer", "warmed", "leftover", "finished", "discarded"]);
  assert.deepEqual(kindsFor("freezer"), ["thawed_fridge", "thawed_room", "discarded"], "frozen milk is thawed first: no Finished");
  assert.deepEqual(kindsFor("thawed_fridge"), ["warmed", "leftover", "finished", "discarded"]);
  assert.deepEqual(kindsFor("warmed"), ["leftover", "finished", "discarded"]);
  assert.deepEqual(kindsFor("leftover"), ["finished", "discarded"]);
  for (const state of Object.keys(STATES)) {
    const batch = deriveBatch("breast", STATES[state], OFFSET);
    assert.deepEqual(kindsFor(state).sort(), allowedNext("breast", batch, NOW).filter((k) => k !== "pumped").sort(), `${state}: nothing extra, nothing missing`);
  }
});

test("formula never offers freezing or thawing, and an expired batch offers only Discarded", () => {
  assert.deepEqual(kindsFor("room", "formula"), ["moved_fridge", "warmed", "leftover", "finished", "discarded"]);
  const expired = deriveBatch("breast", STATES.room, OFFSET);
  const late = at("2026-11-21T01:00");
  assert.deepEqual(groupActions(allowedNext("breast", expired, late), "breast").flatMap((g) => g.actions.map((a) => a.kind)), ["discarded"]);
});

test("the groups are Store, Feed and Done in that order, with Done last, and empty groups are left out", () => {
  assert.deepEqual(groupActions(allowedNext("breast", deriveBatch("breast", STATES.room, OFFSET), NOW), "breast").map((g) => [g.id, g.label]),
    [["store", "Store"], ["feed", "Feed"], ["done", "Done"]]);
  assert.deepEqual(groupActions(allowedNext("breast", deriveBatch("breast", STATES.leftover, OFFSET), NOW), "breast").map((g) => g.id), ["done"], "no Store or Feed group");
  assert.deepEqual(groupActions([], "breast"), []);
  assert.deepEqual(groupActions(["pumped"], "breast"), [], "pumped is never an action");
  const store = groupActions(["moved_fridge", "moved_freezer", "warmed"], "breast")[0].actions;
  assert.deepEqual(store.map((a) => [a.icon, a.label]), [["fridge", "Move to fridge"], ["snow", "Freeze"]]);
  const feed = groupActions(["warmed", "leftover"], "breast")[0];
  assert.deepEqual(feed.actions.map((a) => a.icon), ["flame", "bottle"]);
});

test("labels and hints come from the lifecycle's own labels and windows, not a second copy", () => {
  assert.equal(actionHint("moved_fridge", "breast"), `Keeps up to 4 days`);
  assert.equal(actionHint("moved_fridge", "formula"), "Keeps up to 24 hours");
  assert.equal(actionHint("warmed", "breast"), "Use within 2 hours");
  assert.equal(actionHint("warmed", "formula"), "Use within 1 hour", "formula's shorter window");
  assert.equal(actionHint("leftover", "breast"), "Use within 2 hours of the feed");
  assert.equal(actionHint("leftover", "formula"), "Use within 1 hour of the feed");
  assert.equal(actionHint("moved_freezer", "breast"), "Best within 6 months");
  assert.equal(actionHint("thawed_fridge", "breast"), "Use within 24 hours");
  assert.equal(actionHint("finished", "breast"), "All of it was used");
  assert.equal(actionHint("discarded", "breast"), "Thrown away");
  for (const group of groupActions(["moved_fridge", "warmed", "finished"], "breast")) {
    for (const action of group.actions) assert.equal(action.label, MILK_ACTION_LABEL[action.kind]);
  }
  // The numbers in the hints are the rule constants: change a window and the hint follows.
  assert.equal(DISCARD_AFTER_MS.breast.warmed / 3_600_000, 2);
});

// ---- confirm rules ----

test("Finished and Discarded ask first only while the milk still has time left; a picked time always asks", () => {
  const base = { isTimeEdited: false, local: null };
  assert.deepEqual(confirmFor({ ...base, kind: "discarded", hasTimeLeft: true }), { isRequired: true, question: DISCARD_GOOD_QUESTION });
  assert.deepEqual(confirmFor({ ...base, kind: "finished", hasTimeLeft: true }), { isRequired: true, question: FINISH_QUESTION });
  assert.equal(DISCARD_GOOD_QUESTION, "Discard milk that is still good?");
  assert.deepEqual(confirmFor({ ...base, kind: "discarded", hasTimeLeft: false }), { isRequired: false, question: null }, "expired: no second thought");
  assert.deepEqual(confirmFor({ ...base, kind: "finished", hasTimeLeft: false }), { isRequired: false, question: null });
  assert.deepEqual(confirmFor({ ...base, kind: "moved_fridge", hasTimeLeft: true }), { isRequired: false, question: null }, "storage at now acts at once");
  assert.deepEqual(confirmFor({ ...base, kind: "warmed", hasTimeLeft: true }), { isRequired: false, question: null });
  assert.deepEqual(confirmFor({ kind: "moved_fridge", isTimeEdited: true, hasTimeLeft: true, local: "2026-11-20T21:00" }), { isRequired: true, question: "Move to fridge at 9:00 PM?" });
  assert.deepEqual(confirmFor({ kind: "moved_freezer", isTimeEdited: true, hasTimeLeft: true, local: "2026-11-20T21:00" }), { isRequired: true, question: "Freeze at 9:00 PM?" });
});

test("the time row says Now until a time is picked, then Today, Yesterday or the date", () => {
  const nowLocal = "2026-11-20T21:30";
  assert.equal(whenText("2026-11-20T21:30", nowLocal, false), "Now");
  assert.equal(whenText(null, nowLocal, true), "Now");
  assert.equal(whenText("2026-11-20T21:20", nowLocal, true), "Today 9:20 PM");
  assert.equal(whenText("2026-11-19T23:50", nowLocal, true), "Yesterday 11:50 PM");
  assert.equal(whenText("2026-11-18T08:00", nowLocal, true), "Nov 18, 8:00 AM");
  assert.equal(whenText("2026-11-19T10:00", "2026-11-20T00:05", true), "Yesterday 10:00 AM", "around midnight");
});

// ---- the timeline ----

test("the timeline lists the steps oldest first with a clear label, the place, the deadline, and the current step marked", () => {
  const batch = deriveBatch("breast", [...STATES.fridge, ev("warmed", "2026-11-20T21:00")], OFFSET);
  const items = timelineItems({ type: "breast", steps: batch.steps, extras: [], now: NOW, timeZone: "Asia/Manila" });
  assert.deepEqual(items.map((i) => i.label), ["Pumped", "Moved to fridge", "Warmed"]);
  assert.deepEqual(items.map((i) => i.place), ["Room temp", "Fridge", null]);
  assert.deepEqual(items.map((i) => i.isCurrent), [false, false, true]);
  assert.equal(items[0].time, "8:00 PM");
  assert.match(items[2].deadline ?? "", /^Discard by /);
  assert.equal(items.every((i) => i.by === null), true, "nobody is named when the family has one member");
  const formula = timelineItems({ type: "formula", steps: deriveBatch("formula", STATES.room, OFFSET).steps, extras: [], now: NOW, timeZone: "Asia/Manila" });
  assert.equal(formula[0].label, "Prepared");
});

test("closed steps have no deadline, freezing says Best by, and edited, feed and who-logged-it carry through", () => {
  const closed = deriveBatch("breast", [...STATES.fridge, ev("finished", "2026-11-20T21:10")], OFFSET);
  const items = timelineItems({
    type: "breast", steps: closed.steps, now: NOW, timeZone: "Asia/Manila",
    extras: [{ by: "Mama" }, { editedFrom: ["2026-11-20T19:50:00.000Z"] }, { fromFeed: true, by: "Papa" }],
  });
  assert.equal(items[2].deadline, null, "finished has no discard-by");
  assert.deepEqual([items[1].isEdited, items[1].editedFrom, items[2].fromFeed, items[0].by, items[2].by], [true, "2026-11-20T19:50:00.000Z", true, "Mama", "Papa"]);
  const frozen = timelineItems({ type: "breast", steps: deriveBatch("breast", STATES.freezer, OFFSET).steps, extras: [], now: NOW, timeZone: "Asia/Manila" });
  assert.match(frozen[1].deadline ?? "", /^Best by /);
});

test("History is open with two or more steps and closed with only the creation step; Undo names the step it removes", () => {
  assert.equal(isTimelineOpenByDefault(1), false);
  assert.equal(isTimelineOpenByDefault(2), true);
  assert.equal(isTimelineOpenByDefault(5), true);
  assert.equal(undoQuestion("breast", "moved_fridge"), 'Undo "Moved to fridge"?');
  assert.equal(undoQuestion("breast", "warmed"), 'Undo "Warmed"?');
});

// ---- wiring ----

const read = (path: string) => readFileSync(path, "utf8");

test("the card and the sheet share one actions component and one timeline, with the time editor collapsed by default", () => {
  const actions = read("components/MilkActions.tsx");
  assert.match(actions, /What happened\?/);
  assert.match(actions, /useState\(false\)/, "the picker starts collapsed");
  assert.match(actions, /groupActions\(allowed, type\)/, "driven by the lifecycle's allowed steps");
  assert.match(actions, /role="group" aria-labelledby=/);
  assert.match(actions, /aria-describedby=/);
  assert.match(actions, /When did this happen\?/);
  assert.match(actions, /Pick the time first, then tap what happened\./);
  assert.match(actions, /confirmFor\(/);
  assert.doesNotMatch(actions, /bg-teal/, "no filled green Finished");
  for (const file of ["components/MilkWatchItem.tsx", "components/MilkTrace.tsx"]) {
    const text = read(file);
    assert.match(text, /<MilkActions/, `${file} uses the shared actions`);
    assert.match(text, /<MilkTimeline/, `${file} uses the shared timeline`);
  }
  const timeline = read("components/MilkTimeline.tsx");
  assert.match(timeline, /<ol/);
  assert.match(timeline, /isTimelineOpenByDefault/);
});
