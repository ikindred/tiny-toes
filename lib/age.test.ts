import { test } from "node:test";
import assert from "node:assert/strict";
import { ageParts, dateInZone, formatAge } from "./age.ts";

const age = (birth: string, today: string) => formatAge(birth, today);

test("day 0 is 'Born today', day 1 is singular, then plural days", () => {
  assert.equal(age("2026-11-19", "2026-11-19"), "Born today");
  assert.equal(age("2026-11-19", "2026-11-20"), "1 day old");
  assert.equal(age("2026-11-19", "2026-11-21"), "2 days old");
  assert.equal(age("2026-11-07", "2026-11-19"), "12 days old");
});

test("a birth date in the future is treated as day 0", () => {
  assert.equal(age("2026-11-25", "2026-11-19"), "Born today");
});

test("28-day month: day 27 is days, day 28 is exactly 1 month", () => {
  assert.equal(age("2026-02-01", "2026-02-28"), "27 days old");
  assert.equal(age("2026-02-01", "2026-03-01"), "1 month old");
});

test("29-day month (leap February)", () => {
  assert.equal(age("2028-02-01", "2028-02-29"), "28 days old");
  assert.equal(age("2028-02-01", "2028-03-01"), "1 month old");
});

test("30-day and 31-day months", () => {
  assert.equal(age("2026-04-01", "2026-04-30"), "29 days old");
  assert.equal(age("2026-04-01", "2026-05-01"), "1 month old");
  assert.equal(age("2026-01-01", "2026-01-31"), "30 days old");
  assert.equal(age("2026-01-01", "2026-02-01"), "1 month old");
});

test("exactly 1 month, and 1 month + 5 days", () => {
  assert.equal(age("2026-10-19", "2026-11-19"), "1 month old");
  assert.equal(age("2026-10-19", "2026-11-24"), "1 month, 5 days old");
  assert.equal(age("2026-10-19", "2026-11-20"), "1 month, 1 day old");
});

test("2 months with and without days", () => {
  assert.equal(age("2026-09-19", "2026-11-19"), "2 months old");
  assert.equal(age("2026-09-19", "2026-11-26"), "2 months, 7 days old");
});

test("11 months 30 days, then exactly 12 months drops to years", () => {
  assert.equal(age("2025-11-19", "2026-11-18"), "11 months, 30 days old");
  assert.equal(age("2025-11-19", "2026-11-19"), "1 year old");
});

test("12+ months drop the days and keep singular/plural right", () => {
  assert.equal(age("2025-09-19", "2026-11-19"), "1 year, 2 months old");
  assert.equal(age("2025-09-19", "2026-11-25"), "1 year, 2 months old");
  assert.equal(age("2025-10-19", "2026-11-19"), "1 year, 1 month old");
});

test("2 years and beyond", () => {
  assert.equal(age("2024-11-19", "2026-11-19"), "2 years old");
  assert.equal(age("2024-11-19", "2026-11-20"), "2 years old");
  assert.equal(age("2024-11-19", "2027-02-19"), "2 years, 3 months old");
});

test("month-end births clamp to the last day of shorter months (Jan 31)", () => {
  assert.equal(age("2026-01-31", "2026-02-27"), "27 days old");
  assert.equal(age("2026-01-31", "2026-02-28"), "1 month old");
  assert.equal(age("2026-01-31", "2026-03-01"), "1 month, 1 day old");
  assert.equal(age("2026-01-31", "2026-03-30"), "1 month, 30 days old");
  assert.equal(age("2026-01-31", "2026-03-31"), "2 months old");
});

test("Jan 31 birth in a leap year completes month 1 on Feb 29", () => {
  assert.equal(age("2028-01-31", "2028-02-28"), "28 days old");
  assert.equal(age("2028-01-31", "2028-02-29"), "1 month old");
});

test("May 31 birth: June has 30 days", () => {
  assert.equal(age("2026-05-31", "2026-06-29"), "29 days old");
  assert.equal(age("2026-05-31", "2026-06-30"), "1 month old");
  assert.equal(age("2026-05-31", "2026-07-01"), "1 month, 1 day old");
});

test("Feb 29 births: anniversaries clamp to Feb 28 in non-leap years", () => {
  assert.equal(age("2024-02-29", "2024-03-28"), "28 days old");
  assert.equal(age("2024-02-29", "2024-03-29"), "1 month old");
  assert.equal(age("2024-02-29", "2025-02-27"), "11 months, 29 days old");
  assert.equal(age("2024-02-29", "2025-02-28"), "1 year old");
  assert.equal(age("2024-02-29", "2025-03-01"), "1 year old");
  assert.equal(age("2024-02-29", "2028-02-29"), "4 years old");
});

test("days never exceed 30 and months never go negative across a full year", () => {
  const birth = "2026-01-31";
  const start = Date.UTC(2026, 0, 31);
  for (let offset = 0; offset <= 400; offset++) {
    const today = new Date(start + offset * 86_400_000).toISOString().slice(0, 10);
    const { months, days } = ageParts(birth, today);
    assert.ok(months >= 0 && days >= 0 && days <= 30, `${today}: ${months}m ${days}d`);
  }
});

test("Asia/Manila midnight boundary decides which calendar day it is", () => {
  const justBeforeMidnight = new Date("2026-11-18T15:59:59.000Z"); // 11:59:59 PM on Nov 18 in Manila
  const atMidnight = new Date("2026-11-18T16:00:00.000Z"); // 12:00:00 AM on Nov 19 in Manila
  assert.equal(dateInZone(justBeforeMidnight, "Asia/Manila"), "2026-11-18");
  assert.equal(dateInZone(atMidnight, "Asia/Manila"), "2026-11-19");
  // UTC still says Nov 18 at that instant, so using UTC would be a day off.
  assert.equal(dateInZone(atMidnight, "UTC"), "2026-11-18");
  assert.equal(age("2026-11-18", dateInZone(justBeforeMidnight, "Asia/Manila")), "Born today");
  assert.equal(age("2026-11-18", dateInZone(atMidnight, "Asia/Manila")), "1 day old");
});
