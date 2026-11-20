import { test } from "node:test";
import assert from "node:assert/strict";
import {
  FREQUENCY_DEFAULTS, MAX_TIMES, addTime, endChoiceOf, endDateFor, frequencyOf, needsTime, parseStoredTimes, parseTimeToken,
  reminderSchedule, removeTime, switchFrequency, usableTimes, validateTimes, TIME_DUPLICATE_MESSAGE, TIME_INVALID_MESSAGE,
} from "./med-schedule.ts";

test("chip defaults match the spec", () => {
  assert.deepEqual(FREQUENCY_DEFAULTS.once, ["08:00"]);
  assert.deepEqual(FREQUENCY_DEFAULTS.twice, ["08:00", "20:00"]);
  assert.deepEqual(FREQUENCY_DEFAULTS.three, ["08:00", "14:00", "20:00"]);
  assert.deepEqual(FREQUENCY_DEFAULTS.four, ["06:00", "12:00", "18:00", "22:00"]);
});

test("switching chips keeps edited times when the counts match, otherwise resets to the chip's defaults", () => {
  assert.deepEqual(switchFrequency(["09:30", "21:15"], "twice"), ["09:30", "21:15"], "same count: kept");
  assert.deepEqual(switchFrequency(["09:30", "21:15"], "three"), ["08:00", "14:00", "20:00"], "different count: defaults");
  assert.deepEqual(switchFrequency(["09:30"], "once"), ["09:30"]);
  assert.deepEqual(switchFrequency(["09:30", "21:15"], "custom"), ["09:30", "21:15"], "custom keeps what is there");
  assert.equal(frequencyOf(["07:00", "19:00"]), "twice");
  assert.equal(frequencyOf(["01:00", "02:00", "03:00", "04:00", "05:00"]), "custom");
  assert.equal(frequencyOf([]), "custom");
});

test("custom add and remove stay between 1 and 8 fields", () => {
  assert.deepEqual(addTime(["08:00"]), ["08:00", "12:00"]);
  const full = ["01:00", "02:00", "03:00", "04:00", "05:00", "06:00", "07:00", "08:00"];
  assert.equal(addTime(full).length, MAX_TIMES);
  assert.deepEqual(removeTime(["08:00"], 0), ["08:00"], "never below one");
  assert.deepEqual(removeTime(["08:00", "20:00"], 0), ["20:00"]);
});

test("validation: sorted, no duplicates, valid HH:MM, with a message on the offending field", () => {
  const ok = validateTimes(["20:00", "08:00"]);
  assert.deepEqual([ok.isValid, ok.times], [true, ["08:00", "20:00"]]);
  const dup = validateTimes(["08:00", "20:00", "08:00"]);
  assert.deepEqual([dup.isValid, dup.errors], [false, [null, null, TIME_DUPLICATE_MESSAGE]]);
  const bad = validateTimes(["08:00", "25:00", ""]);
  assert.deepEqual(bad.errors, [null, TIME_INVALID_MESSAGE, TIME_INVALID_MESSAGE]);
  assert.equal(validateTimes([]).isValid, false);
  assert.equal(validateTimes(Array(9).fill("08:00")).isValid, false);
});

test("legacy values never throw: '1', empty, null and the old comma style are read defensively", () => {
  assert.deepEqual(parseStoredTimes(["08:00", "20:00"]), { times: ["08:00", "20:00"], invalid: [] });
  assert.deepEqual(parseStoredTimes(["08:00, 20:00"]), { times: ["08:00", "20:00"], invalid: [] }, "old style in one element");
  assert.deepEqual(parseStoredTimes(["1"]), { times: [], invalid: ["1"] });
  assert.deepEqual(parseStoredTimes([]), { times: [], invalid: [] });
  for (const weird of [null, undefined, 5, {}, [null, 3]]) assert.doesNotThrow(() => parseStoredTimes(weird), String(weird));
  assert.deepEqual(parseStoredTimes("8:00 PM, 8am").times, ["08:00", "20:00"]);
  assert.deepEqual(parseStoredTimes(["20:00", "08:00", "08:00"]).times, ["08:00", "20:00"], "sorted and unique");
  assert.equal(needsTime(["1"]), true);
  assert.equal(needsTime([]), true);
  assert.equal(needsTime(["08:00", "soon"]), true, "anything unreadable needs fixing");
  assert.equal(needsTime(["08:00, 20:00"]), false);
  assert.deepEqual(usableTimes(["08:00", "soon"]), [], "no reminders until fixed");
  assert.equal(parseTimeToken("24:00"), null);
  assert.equal(parseTimeToken("7:60"), null);
});

test("end date chips: ongoing stores none, N days counts the start day, a matching date maps back to its chip", () => {
  assert.equal(endDateFor("ongoing", "2026-11-20", "2026-12-01"), null);
  assert.equal(endDateFor("7d", "2026-11-20", null), "2026-11-26");
  assert.equal(endDateFor("14d", "2026-11-20", null), "2026-12-03");
  assert.equal(endDateFor("custom", "2026-11-20", "2026-12-25"), "2026-12-25");
  assert.equal(endDateFor("custom", "2026-11-20", null), null);
  assert.equal(endChoiceOf("2026-11-20", null), "ongoing");
  assert.equal(endChoiceOf("2026-11-20", "2026-11-26"), "7d");
  assert.equal(endChoiceOf("2026-11-20", "2026-12-25"), "custom");
});

test("reminder schedule: off for stopped, email-off and unreadable medications; legacy rows without the flag stay on", () => {
  const med = { times: ["08:00"], start_date: "2026-11-01", end_date: null, active: true };
  assert.equal(reminderSchedule(med).isActive, true, "no email_reminder column yet: on");
  assert.equal(reminderSchedule({ ...med, email_reminder: true }).isActive, true);
  assert.equal(reminderSchedule({ ...med, email_reminder: false }).isActive, false);
  assert.equal(reminderSchedule({ ...med, active: false }).isActive, false);
  assert.equal(reminderSchedule({ ...med, times: ["1"] }).isActive, false);
  assert.deepEqual(reminderSchedule({ ...med, times: ["08:00, 20:00"] }).times, ["08:00", "20:00"]);
});

import { parseMedicationSchedule } from "./med-schedule.ts";
const form = (fields: Record<string, string>) => (name: string) => fields[name] ?? null;

test("the form is read into a row: sorted times, optional end, email on unless switched off", () => {
  const row = parseMedicationSchedule(form({ times: "20:00,08:00", start_date: "2026-11-20", end_date: "", email_reminder: "1" }));
  assert.deepEqual(row, { times: ["08:00", "20:00"], start_date: "2026-11-20", end_date: null, email_reminder: true });
  assert.equal(parseMedicationSchedule(form({ times: "08:00", start_date: "2026-11-20", email_reminder: "0" })).email_reminder, false);
  assert.equal(parseMedicationSchedule(form({ times: "08:00", start_date: "2026-11-20" })).email_reminder, true, "absent: on");
  assert.throws(() => parseMedicationSchedule(form({ times: "08:00,08:00", start_date: "2026-11-20" })), /already in the list/);
  assert.throws(() => parseMedicationSchedule(form({ times: "", start_date: "2026-11-20" })), /valid time|time like/i);
  assert.throws(() => parseMedicationSchedule(form({ times: "08:00", start_date: "2026-11-20", end_date: "2026-11-19" })), /before the start/);
  assert.throws(() => parseMedicationSchedule(form({ times: "08:00" })), /start date/);
});
