import { test } from "node:test";
import assert from "node:assert/strict";
import {
  advance, cardPose, deckCounter, dragProgress, dragRotation, flickVelocity, flyOffTransform, isTap, retreat, shouldCommitSwipe, visibleCards,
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

test("while dragging, the card tilts by dx/20 degrees and the cards behind grow toward the front", () => {
  assert.equal(dragRotation(100), 5);
  assert.equal(dragRotation(-60), -3);
  assert.equal(dragProgress(0, 300), 0);
  assert.equal(dragProgress(45, 300), 0.5);
  assert.equal(dragProgress(-90, 300), 1);
  assert.equal(dragProgress(400, 300), 1, "capped at 1");
  assert.equal(dragProgress(10, 0), 0);
  const rest = cardPose(1);
  assert.deepEqual(rest, { scale: 0.95, y: 9, rotate: -3 });
  assert.deepEqual(cardPose(2), { scale: 0.9, y: 18, rotate: 2.5 });
  assert.deepEqual(cardPose(0), { scale: 1, y: 0, rotate: 0 });
  assert.deepEqual(cardPose(1, 1), { scale: 1, y: 0, rotate: 0 }, "fully dragged: the next card is at the front");
  assert.deepEqual(cardPose(2, 1), cardPose(1), "and the one behind moves up a place");
  assert.ok(cardPose(1, 0.5).scale > 0.95 && cardPose(1, 0.5).scale < 1);
});

test("the fly-off goes past the edge in the swiped direction, tilted and faded", () => {
  assert.deepEqual(flyOffTransform(1, 300), { x: 420, rotate: 18, opacity: 0 });
  assert.deepEqual(flyOffTransform(-1, 300), { x: -420, rotate: -18, opacity: 0 });
});
