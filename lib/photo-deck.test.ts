import { test } from "node:test";
import assert from "node:assert/strict";
import {
  animatedCards, advance, cardPose, deckCounter, dragProgress, dragRotation, flickVelocity, flyOffTransform, isLocked, isTap, retreat, shouldCommitSwipe, targetTop, visibleCards, ENTER_FROM,
} from "./photo-deck.ts";

test("only the top three cards are visible: 1, 2, 3 and 7 photos", () => {
  assert.deepEqual(visibleCards(0, 0), []);
  assert.deepEqual(visibleCards(1, 0), [{ index: 0, depth: 0 }]);
  assert.deepEqual(visibleCards(2, 0), [{ index: 0, depth: 0 }, { index: 1, depth: 1 }]);
  assert.deepEqual(visibleCards(3, 0).map((c) => c.index), [0, 1, 2]);
  assert.deepEqual(visibleCards(7, 0), [{ index: 0, depth: 0 }, { index: 1, depth: 1 }, { index: 2, depth: 2 }]);
});

test("the deck loops: the cards behind wrap past the end, and a swiped card goes to the back", () => {
  assert.deepEqual(visibleCards(7, 5).map((c) => c.index), [5, 6, 0], "wraps to the first photo");
  assert.deepEqual(visibleCards(7, 6).map((c) => c.index), [6, 0, 1]);
  assert.deepEqual(visibleCards(2, 1).map((c) => c.index), [1, 0]);
  // After advancing from 0 with three photos, the swiped photo (0) is now the last card.
  assert.deepEqual(visibleCards(3, advance(0, 3)).map((c) => c.index), [1, 2, 0]);
});

test("advance and retreat wrap: 5 photos, then back to 1", () => {
  assert.equal(advance(0, 5), 1);
  assert.equal(advance(4, 5), 0, "after the fifth comes the first");
  assert.equal(retreat(0, 5), 4);
  assert.equal(retreat(3, 5), 2);
  assert.equal(advance(0, 1), 0);
  assert.equal(advance(0, 0), 0);
  let top = 0;
  const seen = [top];
  for (let i = 0; i < 5; i += 1) { top = advance(top, 5); seen.push(top); }
  assert.deepEqual(seen, [0, 1, 2, 3, 4, 0]);
});

test("the counter follows the top card", () => {
  assert.equal(deckCounter(0, 5), "1 / 5");
  assert.equal(deckCounter(1, 5), "2 / 5");
  assert.equal(deckCounter(4, 5), "5 / 5");
  assert.equal(deckCounter(0, 1), "1 / 1");
  assert.equal(deckCounter(0, 0), "0 / 0");
});

test("a swipe commits past about 30% of the width, or on a fast flick, in either direction", () => {
  const width = 300;
  assert.equal(shouldCommitSwipe({ dx: 89, width, velocity: 0.1 }), false, "just under 30%");
  assert.equal(shouldCommitSwipe({ dx: 90, width, velocity: 0.1 }), true, "30% exactly");
  assert.equal(shouldCommitSwipe({ dx: -120, width, velocity: -0.1 }), true, "left works too");
  assert.equal(shouldCommitSwipe({ dx: 20, width, velocity: 0.8 }), true, "a quick flick over a short distance");
  assert.equal(shouldCommitSwipe({ dx: -20, width, velocity: -0.8 }), true);
  assert.equal(shouldCommitSwipe({ dx: 20, width, velocity: 0.2 }), false, "a slow short drag springs back");
  assert.equal(shouldCommitSwipe({ dx: 500, width: 0, velocity: 5 }), false, "no width measured yet");
  assert.equal(flickVelocity(40, 20), 2);
  assert.equal(flickVelocity(40, 0), 0);
});

test("a tap is under 6px of movement; anything more is a drag", () => {
  assert.equal(isTap(0), true);
  assert.equal(isTap(5.9), true);
  assert.equal(isTap(6), false);
  assert.equal(isTap(40), false);
});

test("while dragging, the card tilts by dx/20 degrees and the cards behind move toward the slot in front of them", () => {
  assert.equal(dragRotation(100), 5);
  assert.equal(dragRotation(-60), -3);
  assert.equal(dragProgress(0, 300), 0);
  assert.equal(dragProgress(45, 300), 0.5);
  assert.equal(dragProgress(-90, 300), 1);
  assert.equal(dragProgress(400, 300), 1, "capped at 1");
  assert.equal(dragProgress(10, 0), 0);
  assert.deepEqual(cardPose(0), { scale: 1, y: 0, rotate: 0, opacity: 1 });
  assert.deepEqual(cardPose(1), { scale: 0.94, y: 10, rotate: 3, opacity: 0.85 }, "card 2");
  assert.deepEqual(cardPose(2), { scale: 0.88, y: 20, rotate: -3, opacity: 0.85 }, "card 3");
  assert.deepEqual(cardPose(1, 1), cardPose(0), "fully dragged: card 2 is at the top size");
  assert.deepEqual(cardPose(2, 1), cardPose(1), "and card 3 is in card 2's slot");
  const half = cardPose(1, 0.5);
  assert.ok(half.scale > 0.94 && half.scale < 1 && half.y > 0 && half.y < 10 && half.opacity > 0.85 && half.opacity < 1);
  assert.equal(cardPose(3).opacity, 0, "a card past the third is gone");
});

// ---- both directions ----

test("Next and Previous both wrap at the ends, for 1, 2, 3 and 7 photos", () => {
  for (const count of [1, 2, 3, 7]) {
    for (let top = 0; top < count; top += 1) {
      assert.equal(targetTop(top, count, "next"), (top + 1) % count, `next ${top}/${count}`);
      assert.equal(targetTop(top, count, "prev"), (top - 1 + count) % count, `prev ${top}/${count}`);
      assert.equal(targetTop(targetTop(top, count, "next"), count, "prev"), top, "next then prev returns");
    }
  }
  assert.equal(targetTop(6, 7, "next"), 0, "after the last comes the first");
  assert.equal(targetTop(0, 7, "prev"), 6, "before the first comes the last");
});

test("Next: the top card leaves and everyone else moves up a place", () => {
  const cards = animatedCards(7, 0, "next");
  assert.deepEqual(cards.map((c) => [c.index, c.fromDepth, c.toDepth, c.role]), [
    [1, 1, 0, "resting"], [2, 2, 1, "resting"], [3, null, 2, "resting"], [0, 0, 6, "leaving"],
  ].sort((a, b) => (a[2] as number) - (b[2] as number)));
  assert.equal(cards.filter((c) => c.role === "leaving").length, 1);
});

test("Previous: the card from the back slides in on top and the others move down a place", () => {
  const cards = animatedCards(7, 0, "prev");
  const returning = cards.find((c) => c.role === "returning")!;
  assert.deepEqual([returning.index, returning.toDepth], [6, 0], "the last photo comes back to the top");
  assert.equal(returning.fromDepth, null, "it wasn't in the visible deck");
  assert.deepEqual(cards.filter((c) => c.role === "resting").map((c) => [c.index, c.fromDepth, c.toDepth]), [[0, 0, 1], [1, 1, 2], [2, 2, 3]]);
  assert.ok(cards.find((c) => c.index === 2)!.toDepth >= 3, "the old third card drops out of the deck");
  assert.ok(ENTER_FROM.xShare > 1 && ENTER_FROM.opacity === 0, "it enters from beyond the right edge, invisible");
});

test("with few photos the same cards just change places", () => {
  // 3 photos: Previous brings the back card (depth 2) to the top.
  assert.deepEqual(animatedCards(3, 0, "prev").map((c) => [c.index, c.fromDepth, c.toDepth, c.role]),
    [[2, 2, 0, "returning"], [0, 0, 1, "resting"], [1, 1, 2, "resting"]]);
  // 2 photos: the other photo comes to the top and the current one drops behind it.
  assert.deepEqual(animatedCards(2, 0, "prev").map((c) => [c.index, c.toDepth, c.role]), [[1, 0, "returning"], [0, 1, "resting"]]);
  assert.deepEqual(animatedCards(2, 0, "next").map((c) => [c.index, c.toDepth, c.role]), [[1, 0, "resting"], [0, 1, "leaving"]]);
  assert.equal(animatedCards(0, 0, "next").length, 0);
});

test("input is locked while an animation runs", () => {
  assert.equal(isLocked(null), false);
  assert.equal(isLocked({ direction: "next" }), true);
  assert.equal(isLocked({ direction: "prev" }), true);
});

test("the fly-off goes past the edge in the swiped direction, tilted and faded", () => {
  assert.deepEqual(flyOffTransform(1, 300), { x: 420, rotate: 18, opacity: 0 });
  assert.deepEqual(flyOffTransform(-1, 300), { x: -420, rotate: -18, opacity: 0 });
});
