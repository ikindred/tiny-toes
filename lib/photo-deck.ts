// The swipe deck's decisions, pure: which cards show, which photo a drag reveals, and when a release commits. The
// animation itself is the `motion` library's job. The deck is a loop: swipe left for the next photo, right for the previous.

export const DECK_VISIBLE = 3;
/** A drag past this share of the card's width commits the swipe. */
export const COMMIT_DISTANCE_SHARE = 0.3;
/** Or a flick faster than this (px per ms) does, even over a short distance. */
export const COMMIT_VELOCITY = 0.5;
/** Movement under this many px is a tap, not a drag. */
export const TAP_MAX_PX = 6;
/** The drag tilts the card by dx / this many degrees. */
export const ROTATION_DIVISOR = 20;
/** A drag has to pass this many px to the right before the previous photo starts to show behind the card. */
export const REVEAL_THRESHOLD_PX = 8;

export type Side = "left" | "right";

/** The next top card, wrapping from the last back to the first. */
export const advance = (top: number, count: number): number => (count <= 0 ? 0 : (top + 1) % count);
export const retreat = (top: number, count: number): number => (count <= 0 ? 0 : (top - 1 + count) % count);

/** The photo a swipe in that direction brings to the top: left is the next one, right is the previous one. */
export const revealIndex = (top: number, count: number, side: Side): number =>
  side === "left" ? advance(top, count) : retreat(top, count);

/** Which way a drag is going: negative dx is left, positive is right, and a tiny movement is neither. */
export const swipeSide = (dx: number): Side | null => (dx < -REVEAL_THRESHOLD_PX ? "left" : dx > REVEAL_THRESHOLD_PX ? "right" : null);

/** The photos resting behind the top card, in order: the next ones, wrapping. Up to three cards in all. */
export function visibleCards(count: number, top: number): number[] {
  if (count <= 0) return [];
  return Array.from({ length: Math.min(count, DECK_VISIBLE) }, (_, depth) => (top + depth) % count);
}

export const isTap = (movedPx: number): boolean => movedPx < TAP_MAX_PX;

/** Whether a release flies the card off (true) or springs it back (false). `velocity` is px per ms. */
export function shouldCommitSwipe({ dx, width, velocity }: { dx: number; width: number; velocity: number }): boolean {
  if (width <= 0) return false;
  return Math.abs(dx) >= width * COMMIT_DISTANCE_SHARE || Math.abs(velocity) >= COMMIT_VELOCITY;
}

/** How far the drag has gone toward committing, 0 to 1 (the cards behind move with it). */
export const dragProgress = (dx: number, width: number): number =>
  width <= 0 ? 0 : Math.min(Math.abs(dx) / (width * COMMIT_DISTANCE_SHARE), 1);

export const dragRotation = (dx: number): number => dx / ROTATION_DIVISOR;

/** Where the top card ends up when it flies off: well past the edge in the swiped direction. */
export const flyOffDistance = (side: Side, width: number): number => (side === "left" ? -1 : 1) * width * 1.4;

/** The line a screen reader hears when the top photo changes. */
export const photoAnnouncement = (top: number, count: number): string => `Photo ${count <= 0 ? 0 : (top % count) + 1} of ${count}`;
