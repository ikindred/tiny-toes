import { test } from "node:test";
import assert from "node:assert/strict";
import { slideCounter, slideFromScroll, stackLayout, stepIndex, clampIndex } from "./photo-stack.ts";
import {
  MAX_PHOTOS_PER_ENTRY, canAddPhoto, checkPhotoTotal, photoCounterText, planSelection,
} from "./photo-limit.ts";

// ---- the limit ----

test("the limit is 10, with a counter and an Add button that stops at 10", () => {
  assert.equal(MAX_PHOTOS_PER_ENTRY, 10);
  assert.equal(photoCounterText(3), "3 / 10");
  assert.equal(canAddPhoto(9), true);
  assert.equal(canAddPhoto(10), false);
  assert.equal(canAddPhoto(14), false, "an older entry over the limit can't add");
});

test("a selection that fits is accepted whole; one that doesn't keeps the first ones that fit and says how many were skipped", () => {
  assert.deepEqual(planSelection(3, 4), { accepted: 4, skipped: 0, message: null });
  assert.deepEqual(planSelection(0, 10), { accepted: 10, skipped: 0, message: null });
  const over = planSelection(8, 5);
  assert.deepEqual([over.accepted, over.skipped], [2, 3]);
  assert.match(over.message!, /2 were added and 3 skipped/);
  assert.match(planSelection(9, 3).message!, /1 was added and 2 skipped/);
  const full = planSelection(10, 2);
  assert.deepEqual([full.accepted, full.skipped], [0, 2]);
  assert.match(full.message!, /already has 10 photos/);
  assert.deepEqual(planSelection(12, 1).accepted, 0, "legacy entry over the limit");
});

test("the server rule: existing minus removed plus new must fit, and an entry already over 10 may only shrink or stay", () => {
  assert.equal(checkPhotoTotal({ before: 4, removed: 0, added: 6 }).ok, true, "exactly 10");
  const tooMany = checkPhotoTotal({ before: 4, removed: 0, added: 7 });
  assert.deepEqual([tooMany.ok, tooMany.finalCount], [false, 11]);
  assert.match(!tooMany.ok ? tooMany.message : "", /Remove 1 to save/);
  assert.equal(checkPhotoTotal({ before: 10, removed: 1, added: 1 }).ok, true, "swap one for another");
  // Legacy: 14 photos already.
  assert.equal(checkPhotoTotal({ before: 14, removed: 0, added: 0 }).ok, true, "editing the text of an over-limit entry is fine");
  assert.equal(checkPhotoTotal({ before: 14, removed: 3, added: 0 }).ok, true, "reducing is fine, even if still over");
  assert.equal(checkPhotoTotal({ before: 14, removed: 2, added: 2 }).ok, true, "no net growth");
  const grow = checkPhotoTotal({ before: 14, removed: 0, added: 1 });
  assert.equal(grow.ok, false);
  assert.match(!grow.ok ? grow.message : "", /can only be removed, not added/);
});

// ---- the stack ----

test("the stack shows one, two or three prints with the top one clear, and a +N badge past three", () => {
  assert.deepEqual(stackLayout(0), { items: [], badge: null });
  for (const [count, shown, badge] of [[1, 1, null], [2, 2, null], [3, 3, null], [7, 3, "+4"], [4, 3, "+1"]] as const) {
    const layout = stackLayout(count);
    assert.equal(layout.items.length, shown, `${count} photos`);
    assert.equal(layout.badge, badge, `${count} photos badge`);
    const top = layout.items.find((i) => i.z === shown)!;
    assert.equal(top.index, 0, "the first photo is on top");
    assert.ok(Math.abs(top.rotate) <= 2, "and nearly straight");
  }
  const three = stackLayout(3).items;
  assert.equal(new Set(three.map((i) => i.rotate)).size, 3, "each print has its own rotation");
  assert.deepEqual(three.map((i) => i.z), [3, 2, 1]);
});

// ---- carousel ----

test("the counter and slide index follow the swipe, clamped to the photos", () => {
  assert.equal(slideCounter(1, 6), "2 / 6");
  assert.equal(slideCounter(0, 1), "1 / 1");
  assert.equal(slideCounter(99, 6), "6 / 6");
  assert.equal(slideFromScroll(0, 320, 6), 0);
  assert.equal(slideFromScroll(330, 320, 6), 1, "nearest slide while still settling");
  assert.equal(slideFromScroll(2 * 320, 320, 6), 2);
  assert.equal(slideFromScroll(10_000, 320, 6), 5);
  assert.equal(slideFromScroll(100, 0, 6), 0, "no width yet");
  assert.equal(clampIndex(-3, 4), 0);
  assert.equal(clampIndex(0, 0), 0);
});

test("the lightbox steps wrap around in both directions", () => {
  assert.equal(stepIndex(0, 1, 5), 1);
  assert.equal(stepIndex(4, 1, 5), 0, "past the last goes to the first");
  assert.equal(stepIndex(0, -1, 5), 4, "before the first goes to the last");
  assert.equal(stepIndex(0, 1, 1), 0);
  assert.equal(stepIndex(0, 1, 0), 0);
});
