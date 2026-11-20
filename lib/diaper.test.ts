import { test } from "node:test";
import assert from "node:assert/strict";
import {
  DIAPER_CHANGE_OR_FILTER, ONE_TAP_KINDS, countDiaperChanges, diaperChangedFromEditForm, isDiaperChange, isDiaperTaggable,
  isOneTapKind, lastDiaperChange, parseDiaperToggle,
} from "./diaper.ts";

const form = (entries: Record<string, string>) => (name: string) => entries[name] ?? null;

// ---- the definition: tagged pee/poop plus dry changes ----

test("a diaper change is a tagged pee or poop, or a dry diaper_change log", () => {
  assert.equal(isDiaperChange({ kind: "pee", diaper_changed: true }), true);
  assert.equal(isDiaperChange({ kind: "poop", diaper_changed: true }), true);
  assert.equal(isDiaperChange({ kind: "diaper_change" }), true);
  assert.equal(isDiaperChange({ kind: "diaper_change", diaper_changed: false }), true, "a dry change needs no tag");
});

test("untagged pee and poop, feeds and milk are not diaper changes", () => {
  assert.equal(isDiaperChange({ kind: "pee", diaper_changed: false }), false);
  assert.equal(isDiaperChange({ kind: "poop" }), false);
  assert.equal(isDiaperChange({ kind: "pee", diaper_changed: null }), false);
  assert.equal(isDiaperChange({ kind: "feed" }), false);
  assert.equal(isDiaperChange({ kind: "milk" }), false);
});

test("the tag on a kind that can't carry it is ignored", () => {
  assert.equal(isDiaperChange({ kind: "feed", diaper_changed: true }), false);
  assert.equal(isDiaperChange({ kind: "milk", diaper_changed: true }), false);
});

test("the count equals tagged pee/poop logs plus dry changes, exactly", () => {
  const logs = [
    { kind: "pee", diaper_changed: true }, { kind: "pee", diaper_changed: false }, { kind: "poop", diaper_changed: true },
    { kind: "poop" }, { kind: "feed" }, { kind: "diaper_change" }, { kind: "diaper_change" }, { kind: "milk" },
    { kind: "feed", diaper_changed: true },
  ];
  const taggedPeePoop = logs.filter((l) => (l.kind === "pee" || l.kind === "poop") && l.diaper_changed === true).length;
  const dry = logs.filter((l) => l.kind === "diaper_change").length;
  assert.equal(countDiaperChanges(logs), taggedPeePoop + dry);
  assert.equal(countDiaperChanges(logs), 4);
  assert.equal(countDiaperChanges([]), 0);
});

test("a tagged pee and a dry change are counted separately, never merged or double counted", () => {
  assert.equal(countDiaperChanges([{ kind: "pee", diaper_changed: true }, { kind: "diaper_change" }]), 2);
});

test("only pee and poop are taggable", () => {
  assert.equal(isDiaperTaggable("pee"), true);
  assert.equal(isDiaperTaggable("poop"), true);
  for (const other of ["feed", "milk", "diaper_change", "", null, undefined]) assert.equal(isDiaperTaggable(other), false, String(other));
});

// ---- last diaper change ----

test("the last diaper change is the newest tagged log or dry change, ignoring newer untagged logs", () => {
  const logs = [
    { id: "a", kind: "pee", diaper_changed: true, logged_at: "2026-11-20T01:00:00.000Z" },
    { id: "b", kind: "diaper_change", logged_at: "2026-11-20T03:00:00.000Z" },
    { id: "c", kind: "poop", diaper_changed: false, logged_at: "2026-11-20T05:00:00.000Z" },
    { id: "d", kind: "feed", logged_at: "2026-11-20T06:00:00.000Z" },
    { id: "e", kind: "poop", diaper_changed: true, logged_at: "2026-11-20T02:00:00.000Z" },
  ];
  assert.equal(lastDiaperChange(logs)?.id, "b");
  assert.equal(lastDiaperChange([...logs].reverse())?.id, "b", "input order doesn't matter");
});

test("the last diaper change compares instants, not strings, across UTC offsets", () => {
  const logs = [
    { id: "late-utc", kind: "diaper_change", logged_at: "2026-11-20T04:00:00.000Z" },
    { id: "earlier-manila", kind: "diaper_change", logged_at: "2026-11-20T11:59:00+08:00" }, // 03:59Z
  ];
  assert.equal(lastDiaperChange(logs)?.id, "late-utc");
});

test("no diaper change means null", () => {
  assert.equal(lastDiaperChange([]), null);
  assert.equal(lastDiaperChange([{ kind: "pee", diaper_changed: false, logged_at: "2026-11-20T01:00:00.000Z" }]), null);
});

test("the database filter spells out the same definition", () => {
  assert.equal(DIAPER_CHANGE_OR_FILTER, "kind.eq.diaper_change,and(kind.in.(pee,poop),diaper_changed.eq.true)");
});

// ---- one-tap kinds (what addQuickLog accepts) ----

test("addQuickLog accepts pee, poop, feed and the dry diaper change, and rejects everything else", () => {
  for (const kind of ONE_TAP_KINDS) assert.equal(isOneTapKind(kind), true, kind);
  assert.equal(isOneTapKind("diaper_change"), true);
  for (const bad of ["milk", "diaper", "Pee", "", null, undefined, "pee; drop table"]) assert.equal(isOneTapKind(bad), false, String(bad));
});

// ---- form parsing behind the actions ----

test("the chip toggle request needs an id and an explicit true or false", () => {
  assert.deepEqual(parseDiaperToggle(form({ id: "log-1", value: "true" })), { id: "log-1", value: true });
  assert.deepEqual(parseDiaperToggle(form({ id: "log-1", value: "false" })), { id: "log-1", value: false });
  assert.throws(() => parseDiaperToggle(form({ value: "true" })), /Missing log id/);
  assert.throws(() => parseDiaperToggle(form({ id: "", value: "true" })), /Missing log id/);
  for (const bad of ["", "yes", "1", "TRUE", "on"]) assert.throws(() => parseDiaperToggle(form({ id: "x", value: bad })), /Invalid diaper change value/, bad);
  assert.throws(() => parseDiaperToggle(form({ id: "x" })), /Invalid diaper change value/);
});

test("the edit sheet tag: on, off, and untouched for rows without the toggle", () => {
  assert.equal(diaperChangedFromEditForm(form({ diaper_field: "1", diaper_changed: "on" })), true);
  assert.equal(diaperChangedFromEditForm(form({ diaper_field: "1" })), false, "unchecked boxes aren't submitted");
  assert.equal(diaperChangedFromEditForm(form({ diaper_field: "1", diaper_changed: "off" })), false);
  assert.equal(diaperChangedFromEditForm(form({})), undefined, "a feed or milk row has no toggle");
  assert.equal(diaperChangedFromEditForm(form({ diaper_changed: "on" })), undefined, "no marker means the row has no toggle");
});
