import { test } from "node:test";
import assert from "node:assert/strict";
import {
  advance, dragProgress, dragRotation, flyOffDistance, isTap, photoAnnouncement, retreat, revealIndex, shouldCommitSwipe, swipeSide, visibleCards,
} from "./photo-deck.ts";
import { BEHIND_OPACITY, BEHIND_TILT_MAX, BEHIND_TILT_MIN, TOP_TILT_MAX, hashString, stackTransform } from "./stack-transform.ts";

// ---- the seeded pile ----

const SEEDS = Array.from({ length: 300 }, (_, i) => `baby-id/${i}-photo-${(i * 7919) % 1000}.jpg`);

test("the same seed and depth always give the same pose (no randomness at render time)", () => {
  for (const seed of SEEDS.slice(0, 40)) {
    for (const depth of [0, 1, 2, 5]) assert.deepEqual(stackTransform(seed, depth), stackTransform(seed, depth), `${seed} @ ${depth}`);
  }
  assert.equal(hashString("abc"), hashString("abc"));
  assert.notEqual(hashString("abc"), hashString("abd"));
  assert.notDeepEqual(stackTransform("entry-a/photo-1", 1), stackTransform("entry-b/photo-1", 1), "different piles differ");
});

test("every pose stays inside its bounds, and nothing behind the top is ever straight", () => {
  for (const seed of SEEDS) {
    const top = stackTransform(seed, 0);
    assert.ok(Math.abs(top.rotate) <= TOP_TILT_MAX, `top tilt ${top.rotate}`);
    assert.deepEqual([top.x, top.y, top.scale, top.opacity], [0, 0, 1, 1]);
    for (const depth of [1, 2]) {
      const pose = stackTransform(seed, depth);
      assert.ok(Math.abs(pose.rotate) >= BEHIND_TILT_MIN - 0.01 && Math.abs(pose.rotate) <= BEHIND_TILT_MAX + 0.01, `tilt ${pose.rotate} @ ${depth}`);
      assert.notEqual(pose.rotate, 0, "never exactly straight behind the top");
      assert.ok(pose.x >= -8 && pose.x <= 8, `x ${pose.x}`);
      assert.ok(pose.y >= 6 && pose.y <= 16, `y ${pose.y}`);
      assert.equal(pose.opacity, BEHIND_OPACITY);
    }
    assert.ok(stackTransform(seed, 1).scale >= 0.94 && stackTransform(seed, 1).scale <= 0.97);
    assert.ok(stackTransform(seed, 2).scale >= 0.9 && stackTransform(seed, 2).scale <= 0.93);
    assert.ok(stackTransform(seed, 2).scale < stackTransform(seed, 1).scale, "deeper is smaller");
  }
});

test("neighbouring cards never lean the same way by the same amount, and the pile has variety", () => {
  const rotations = new Set<number>();
  for (const seed of SEEDS) {
    const [one, two] = [stackTransform(seed, 1), stackTransform(seed, 2)];
    assert.ok(Math.sign(one.rotate) !== Math.sign(two.rotate), `${seed}: signs ${one.rotate} / ${two.rotate}`);
    assert.ok(Math.abs(Math.abs(one.rotate) - Math.abs(two.rotate)) >= 1.4, `${seed}: magnitudes ${one.rotate} / ${two.rotate}`);
    assert.notEqual(stackTransform(seed, 0).rotate, one.rotate, "the top differs from the card behind it");
    rotations.add(one.rotate);
  }
  assert.ok(rotations.size > 100, "different photos get different tilts");
  assert.equal(stackTransform("x", 3).opacity, 0, "a card past the third is gone");
  assert.deepEqual(stackTransform("x", 3).rotate, stackTransform("x", 2).rotate);
});

test("a card that moves to a new depth takes that depth's pose", () => {
  assert.notDeepEqual(stackTransform("p", 2), stackTransform("p", 1));
  assert.notDeepEqual(stackTransform("p", 1), stackTransform("p", 0));
});

// ---- index math, both directions, with wrap ----

test("swiping left goes to the next photo and right to the previous, wrapping at the ends, for 1, 2, 3 and 7 photos", () => {
  for (const count of [1, 2, 3, 7]) {
    for (let top = 0; top < count; top += 1) {
      assert.equal(revealIndex(top, count, "left"), (top + 1) % count, `left ${top}/${count}`);
      assert.equal(revealIndex(top, count, "right"), (top - 1 + count) % count, `right ${top}/${count}`);
      assert.equal(revealIndex(revealIndex(top, count, "left"), count, "right"), top, "left then right returns");
    }
  }
  assert.equal(revealIndex(6, 7, "left"), 0, "after the last comes the first");
  assert.equal(revealIndex(0, 7, "right"), 6, "before the first comes the last");
  assert.deepEqual([advance(4, 5), retreat(0, 5), advance(0, 0), retreat(0, 0)], [0, 4, 0, 0]);
});

test("the photo revealed behind the card depends on the drag direction", () => {
  const top = 2;
  const count = 5;
  assert.equal(swipeSide(-40), "left");
  assert.equal(swipeSide(40), "right");
  assert.equal(swipeSide(3), null, "a tiny movement reveals nothing yet");
  assert.equal(swipeSide(0), null);
  assert.equal(revealIndex(top, count, swipeSide(-40)!), 3, "dragging left reveals index + 1");
  assert.equal(revealIndex(top, count, swipeSide(40)!), 1, "dragging right reveals index - 1");
  assert.equal(revealIndex(0, count, swipeSide(40)!), 4, "wrapping to the last photo");
});

test("only the top three cards are in the deck, and the resting ones are the next photos", () => {
  assert.deepEqual(visibleCards(0, 0), []);
  assert.deepEqual(visibleCards(1, 0), [0]);
  assert.deepEqual(visibleCards(2, 0), [0, 1]);
  assert.deepEqual(visibleCards(3, 1), [1, 2, 0]);
  assert.deepEqual(visibleCards(7, 0), [0, 1, 2]);
  assert.deepEqual(visibleCards(7, 6), [6, 0, 1], "wraps past the end");
});

// ---- release rules ----

test("a swipe commits past about 30% of the width, or on a fast flick, in either direction", () => {
  const width = 300;
  assert.equal(shouldCommitSwipe({ dx: 89, width, velocity: 0.1 }), false, "just under 30%");
  assert.equal(shouldCommitSwipe({ dx: 90, width, velocity: 0.1 }), true, "30% exactly");
  assert.equal(shouldCommitSwipe({ dx: -120, width, velocity: -0.1 }), true, "left works too");
  assert.equal(shouldCommitSwipe({ dx: 20, width, velocity: 0.8 }), true, "a quick flick over a short distance");
  assert.equal(shouldCommitSwipe({ dx: -20, width, velocity: -0.8 }), true);
  assert.equal(shouldCommitSwipe({ dx: 20, width, velocity: 0.2 }), false, "a slow short drag springs back");
  assert.equal(shouldCommitSwipe({ dx: 500, width: 0, velocity: 5 }), false, "no width measured yet");
});

test("a tap is under 6px of movement, and the drag maths follows the finger", () => {
  assert.deepEqual([isTap(0), isTap(5.9), isTap(6), isTap(40)], [true, true, false, false]);
  assert.equal(dragRotation(100), 5);
  assert.equal(dragRotation(-60), -3);
  assert.deepEqual([dragProgress(0, 300), dragProgress(45, 300), dragProgress(-90, 300), dragProgress(400, 300), dragProgress(10, 0)], [0, 0.5, 1, 1, 0]);
  assert.equal(flyOffDistance("left", 300), -420);
  assert.equal(flyOffDistance("right", 300), 420);
  assert.equal(photoAnnouncement(1, 5), "Photo 2 of 5");
  assert.equal(photoAnnouncement(0, 0), "Photo 0 of 0");
});
