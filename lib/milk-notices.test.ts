import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { deriveBatch, type MilkEventKind } from "./milk-lifecycle.ts";
import { NOTICE_COLORS, SOON_MS, milkHeadlineFromEvents, milkNotice, type NoticeTone } from "./milk-notices.ts";
import type { MilkType } from "./milk.ts";

const TZ = "Asia/Manila";
const OFFSET = "+08:00";
// 10:45 AM Manila on Nov 20, 2026
const PUMP = "2026-11-20T02:45:00.000Z";
const at = (hhmm: string) => new Date(`2026-11-20T${hhmm}:00+08:00`); // Manila clock time that day
const ev = (kind: MilkEventKind, time: Date | string) => ({ kind, at: typeof time === "string" ? new Date(time) : time });
const notice = (type: MilkType, events: ReturnType<typeof ev>[], now: Date) =>
  milkNotice({ type, batch: deriveBatch(type, events, OFFSET), now, timeZone: TZ })!;

// ---- every state ----

test("fresh at room temperature: use or chill, with the 4 hour and 4 day detail", () => {
  const n = notice("breast", [ev("pumped", PUMP)], at("13:13"));
  assert.deepEqual([n.headline, n.tone], ["Use or chill by 2:45 PM", "calm"]);
  assert.equal(n.detail, "Fresh milk is good for 4 hours at room temperature. Put it in the fridge before then to keep it up to 4 days.");
  assert.equal(n.why, "Pumped at 10:45 AM, plus 4 hours = 2:45 PM.");
});

test("fresh in the fridge: the day and time, counted from the pump", () => {
  const n = notice("breast", [ev("pumped", PUMP), ev("moved_fridge", at("11:00"))], at("13:13"));
  assert.match(n.headline, /^Use by \w{3} 10:45 AM$/);
  assert.equal(n.detail, "Fresh milk keeps up to 4 days in the fridge. Freeze it if you won't use it by then.");
  assert.match(n.why, /^Pumped at 10:45 AM\. Fridge milk is counted from then, plus 4 days = \w{3} 10:45 AM\.$/);
});

test("frozen: best within 6 months, with both dates in the why; past best quality stays calm", () => {
  const events = [ev("pumped", PUMP), ev("moved_freezer", at("11:00"))];
  const n = notice("breast", events, at("13:13"));
  assert.deepEqual([n.headline, n.tone], ["Best used within 6 months", "calm"]);
  assert.equal(n.detail, "Quality drops after 6 months, and it should be thrown out after 12. Thaw it in the fridge, not on the counter.");
  assert.match(n.why, /^Frozen at 11:00 AM\. Best within 6 months \(until May 20, 2027, 11:00 AM\), thrown out after 12 months \(Nov 20, 2027, 11:00 AM\)\.$/);
  const past = notice("breast", events, new Date("2027-06-01T00:00:00+08:00"));
  assert.equal(past.tone, "calm", "past 6 months is a quality note, not expiry");
  assert.equal(past.headline, "Best used within 6 months");
});

test("thawed in the fridge and thawed at room temperature", () => {
  const frozen = [ev("pumped", PUMP), ev("moved_freezer", at("11:00"))];
  const fridge = notice("breast", [...frozen, ev("thawed_fridge", at("12:00"))], at("13:13"));
  assert.equal(fridge.headline, "Use within 24 hours, by Tomorrow 12:00 PM");
  assert.equal(fridge.detail, "Thawed milk stays in the fridge. Don't freeze it again.");
  assert.equal(fridge.why, "Thawed in the fridge at 12:00 PM, plus 24 hours = Tomorrow 12:00 PM.");
  const room = notice("breast", [...frozen, ev("thawed_room", at("12:00"))], at("13:13"));
  assert.equal(room.headline, "Use within 2 hours, by 2:00 PM");
  assert.equal(room.detail, "Thawed milk shouldn't sit out longer. Don't freeze it again.");
  assert.equal(room.why, "Brought to room temperature at 12:00 PM, plus 2 hours = 2:00 PM.");
});

test("warmed: use by the time, and the why is the plain sum when nothing earlier applies", () => {
  const n = notice("breast", [ev("pumped", PUMP), ev("moved_fridge", at("11:00")), ev("warmed", at("13:07"))], at("13:13"));
  assert.deepEqual([n.headline, n.tone], ["Use by 3:07 PM", "calm"]);
  assert.equal(n.detail, "Warmed milk can't go back in the fridge or be warmed again. Pour out whatever is left after the deadline.");
  assert.equal(n.why, "Warmed at 1:07 PM, plus 2 hours = 3:07 PM.");
});

test("warmed with an earlier deadline already running: the why explains that the earlier time applies", () => {
  // Room milk pumped 10:45 AM is due 2:45 PM; warming at 1:07 PM would add 2 hours (3:07 PM) but cannot extend it.
  const n = notice("breast", [ev("pumped", PUMP), ev("warmed", at("13:07"))], at("13:13"));
  assert.equal(n.headline, "Use by 2:45 PM");
  assert.equal(n.why, "Warmed at 1:07 PM; the 2-hour limit would end at 3:07 PM, but the milk was already due at 2:45 PM, so the earlier time applies.");
});

test("leftover with the cap applied, and without it", () => {
  const capped = notice("breast", [ev("pumped", PUMP), ev("leftover", at("14:40"))], at("14:41"));
  assert.equal(capped.headline, "Soon: Finish or pour out by 2:45 PM");
  assert.equal(capped.why, "Leftover at 2:40 PM; the 2-hour limit would end at 4:40 PM, but the milk was already due at 2:45 PM, so the earlier time applies.");
  assert.equal(capped.detail, "Milk your baby has drunk from can't be saved for another feed. Don't refrigerate or freeze it.");
  const plain = notice("breast", [ev("pumped", PUMP), ev("moved_fridge", at("11:00")), ev("leftover", at("13:00"))], at("13:13"));
  assert.equal(plain.headline, "Finish or pour out by 3:00 PM");
  assert.equal(plain.why, "Leftover at 1:00 PM, plus 2 hours = 3:00 PM.");
  assert.equal(plain.tone, "calm");
});

test("formula uses its own windows in equally short wording", () => {
  const room = notice("formula", [ev("pumped", PUMP)], at("11:00"));
  assert.deepEqual([room.headline, room.why], ["Use or chill by 12:45 PM", "Prepared at 10:45 AM, plus 2 hours = 12:45 PM."]);
  assert.match(room.detail, /2 hours at room temperature.*24 hours/);
  assert.match(notice("formula", [ev("pumped", PUMP), ev("moved_fridge", at("11:00"))], at("11:30")).detail, /24 hours in the fridge\. Don't freeze it\./);
  const warmed = notice("formula", [ev("pumped", PUMP), ev("moved_fridge", at("11:00")), ev("warmed", at("13:00"))], at("13:05"));
  assert.match(warmed.why, /plus 1 hour = 2:00 PM/);
  assert.match(notice("formula", [ev("pumped", PUMP), ev("leftover", at("11:00"))], at("11:05")).detail, /^Formula your baby has drunk from can't be saved/);
});

// ---- tones and boundaries ----

test("soon starts under 30 minutes left: exactly 30 is calm, one second less is soon", () => {
  const events = [ev("pumped", PUMP)]; // due 2:45 PM
  const due = at("14:45").getTime();
  assert.equal(notice("breast", events, new Date(due - SOON_MS)).tone, "calm");
  const soon = notice("breast", events, new Date(due - SOON_MS + 1000));
  assert.deepEqual([soon.tone, soon.headline], ["soon", "Soon: Use or chill by 2:45 PM"]);
});

test("at and after the deadline: Discard now in the expired tone, with the time it was good until", () => {
  const events = [ev("pumped", PUMP)];
  const due = at("14:45").getTime();
  assert.equal(notice("breast", events, new Date(due - 1)).tone, "soon", "one millisecond before: still usable");
  for (const offset of [0, 60_000, 3 * 3_600_000]) {
    const n = notice("breast", events, new Date(due + offset));
    assert.deepEqual([n.headline, n.detail, n.tone], ["Discard now", "It was good until 2:45 PM.", "expired"]);
  }
});

test("frozen milk is expired at 12 months, with a dated 'good until'", () => {
  const n = notice("breast", [ev("pumped", PUMP), ev("moved_freezer", at("11:00"))], new Date("2027-11-21T00:00:00+08:00"));
  assert.deepEqual([n.headline, n.tone], ["Discard now", "expired"]);
  assert.equal(n.detail, "It was good until Nov 20, 11:00 AM.", "a past date, never a bare weekday");
});

test("no healthy batch ever gets the expired tone, in any state", () => {
  const frozen = [ev("pumped", PUMP), ev("moved_freezer", at("11:00"))];
  const cases: [MilkType, ReturnType<typeof ev>[]][] = [
    ["breast", [ev("pumped", PUMP)]],
    ["breast", [ev("pumped", PUMP), ev("moved_fridge", at("11:00"))]],
    ["breast", frozen],
    ["breast", [...frozen, ev("thawed_fridge", at("12:00"))]],
    ["breast", [...frozen, ev("thawed_room", at("12:00"))]],
    ["breast", [ev("pumped", PUMP), ev("moved_fridge", at("11:00")), ev("warmed", at("13:00"))]],
    ["breast", [ev("pumped", PUMP), ev("moved_fridge", at("11:00")), ev("leftover", at("13:00"))]],
    ["formula", [ev("pumped", PUMP)]],
    ["formula", [ev("pumped", PUMP), ev("moved_fridge", at("11:00")), ev("leftover", at("13:00"))]],
  ];
  for (const [type, events] of cases) {
    // Prepared formula at room temperature is only good for 2 hours, so check that one at 11:00 AM.
    const n = notice(type, events, type === "formula" && events.length === 1 ? at("11:00") : at("13:13"));
    assert.notEqual(n.tone, "expired", `${type} ${events.map((e) => e.kind).join(">")}`);
    assert.notEqual(n.headline, "Discard now");
  }
});

test("closed batches have no notice, and the headline-only helper reads a row's events", () => {
  assert.equal(milkNotice({ type: "breast", batch: deriveBatch("breast", [ev("pumped", PUMP), ev("finished", at("12:00"))], OFFSET), now: at("13:13"), timeZone: TZ }), null);
  const events = [{ kind: "pumped", at: PUMP }, { kind: "warmed", at: at("13:07").toISOString(), voided_at: null }];
  assert.equal(milkHeadlineFromEvents("breast", events, at("13:13"), TZ, OFFSET), "Use by 2:45 PM");
  assert.equal(milkHeadlineFromEvents("breast", [{ kind: "pumped", at: PUMP }, { kind: "finished", at: at("12:00").toISOString() }], at("13:13"), TZ, OFFSET), null);
  assert.equal(milkHeadlineFromEvents("breast", [], at("13:13"), TZ, OFFSET), null, "unreadable history: no line");
});

// ---- colours ----

const luminance = (hex: string) => {
  const channel = (i: number) => {
    const v = parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(0) + 0.7152 * channel(1) + 0.0722 * channel(2);
};
const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

test("every tone's headline and detail text meet WCAG AA (4.5:1) on its background", () => {
  for (const tone of ["calm", "soon", "expired"] as NoticeTone[]) {
    const c = NOTICE_COLORS[tone];
    assert.ok(contrast(c.headline, c.background) >= 4.5, `${tone} headline ${contrast(c.headline, c.background).toFixed(2)}`);
    assert.ok(contrast(c.detail, c.background) >= 4.5, `${tone} detail ${contrast(c.detail, c.background).toFixed(2)}`);
  }
});

// ---- one source for the copy ----

test("the notice wording exists only in lib/milk-notices.ts", () => {
  const phrases = ["Use or chill by", "Finish or pour out by", "Best used within", "Pour out whatever is left", "Discard now\"", "was good until"];
  const files = ["app", "components", "lib"].flatMap((dir) => readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile() && /\.tsx?$/.test(e.name) && !e.name.endsWith(".test.ts"))
    .map((e) => `${e.parentPath}/${e.name}`));
  for (const file of files.filter((f) => !f.endsWith("lib/milk-notices.ts"))) {
    const source = readFileSync(file, "utf8");
    for (const phrase of phrases) assert.equal(source.includes(phrase), false, `${file} repeats "${phrase}"`);
  }
});
