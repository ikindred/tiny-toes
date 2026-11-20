// The swipeable card stack for an entry's photos (phones). Pure: the component feeds in pointer measurements and
// renders what these return. The deck loops: a swiped-away card goes to the back.

export const DECK_VISIBLE = 3;
/** A drag past this share of the card's width commits the swipe. */
export const COMMIT_DISTANCE_SHARE = 0.3;
/** Or a flick faster than this (px per ms) does, even over a short distance. */
export const COMMIT_VELOCITY = 0.5;
/** Movement under this many px is a tap, not a drag. */
export const TAP_MAX_PX = 6;
/** The drag tilts the card by dx / this many degrees. */
export const ROTATION_DIVISOR = 20;
export const FLY_OFF_MS = 250;
export const SPRING_BACK_MS = 200;

export interface DeckCard { /** which photo */ index: number; /** 0 is the top card */ depth: number }

/** The cards to render, top first: up to three, wrapping around the end of the photos. */
export function visibleCards(count: number, top: number): DeckCard[] {
  if (count <= 0) return [];
  return Array.from({ length: Math.min(count, DECK_VISIBLE) }, (_, depth) => ({ index: (top + depth) % count, depth }));
}

/** The next top card, wrapping from the last back to the first. */
export const advance = (top: number, count: number): number => (count <= 0 ? 0 : (top + 1) % count);
export const retreat = (top: number, count: number): number => (count <= 0 ? 0 : (top - 1 + count) % count);

/** "2 / 5" for the current top card. */
export const deckCounter = (top: number, count: number): string => `${count <= 0 ? 0 : (top % count) + 1} / ${count}`;

export const isTap = (movedPx: number): boolean => movedPx < TAP_MAX_PX;

/** Whether a release flies the card off (true) or springs it back (false). */
export function shouldCommitSwipe({ dx, width, velocity }: { dx: number; width: number; velocity: number }): boolean {
  if (width <= 0) return false;
  return Math.abs(dx) >= width * COMMIT_DISTANCE_SHARE || Math.abs(velocity) >= COMMIT_VELOCITY;
}

/** A flick's speed in px per ms from the last two pointer samples; 0 when there is no time between them. */
export const flickVelocity = (dx: number, dtMs: number): number => (dtMs > 0 ? dx / dtMs : 0);

/** How far the drag has gone toward committing, 0 to 1 (the card behind grows with it). */
export const dragProgress = (dx: number, width: number): number =>
  width <= 0 ? 0 : Math.min(Math.abs(dx) / (width * COMMIT_DISTANCE_SHARE), 1);

export const dragRotation = (dx: number): number => dx / ROTATION_DIVISOR;

export interface CardPose { scale: number; y: number; rotate: number; opacity: number }

// Resting poses: the top card is full size and clear; the two behind are smaller, lower, tilted and slightly dimmed so
// their edges and a slice of their photos show on both sides and at the bottom.
const POSES: readonly CardPose[] = [
  { scale: 1, y: 0, rotate: 0, opacity: 1 },
  { scale: 0.94, y: 10, rotate: 3, opacity: 0.85 },
  { scale: 0.88, y: 20, rotate: -3, opacity: 0.85 },
];

const lerp = (from: number, to: number, t: number) => from + (to - from) * t;

/** A card's pose at a depth. While the top card is dragged (progress 0 to 1) each card behind moves toward the pose in front of it. */
export function cardPose(depth: number, progress = 0): CardPose {
  if (depth >= POSES.length) return { ...POSES[POSES.length - 1], opacity: 0 };
  const here = POSES[depth];
  if (depth === 0) return here;
  const ahead = POSES[depth - 1];
  return {
    scale: lerp(here.scale, ahead.scale, progress), y: lerp(here.y, ahead.y, progress),
    rotate: lerp(here.rotate, ahead.rotate, progress), opacity: lerp(here.opacity, ahead.opacity, progress),
  };
}

// ---- One animation for both directions ----

export type Direction = "next" | "prev";

/** The top card once the animation ends: Next goes forward, Previous brings the card from the back. */
export const targetTop = (top: number, count: number, direction: Direction): number =>
  direction === "next" ? advance(top, count) : retreat(top, count);

export type CardRole = "resting" | "leaving" | "returning";

export interface AnimatedCard {
  index: number;
  /** Depth before the animation (null when the card isn't in the deck yet) and after it (3 or more means it drops out) */
  fromDepth: number | null;
  toDepth: number;
  role: CardRole;
}

/**
 * Every card to render during an animation, top first. Next: the top card leaves (to the back) and the others move up
 * one place. Previous: the card at the back slides in over the deck and the others move down one place.
 */
export function animatedCards(count: number, top: number, direction: Direction): AnimatedCard[] {
  if (count <= 0) return [];
  const target = targetTop(top, count, direction);
  const indices = [...new Set([...visibleCards(count, top), ...visibleCards(count, target)].map((c) => c.index))];
  const depthFrom = (index: number, base: number) => (index - base + count) % count;
  return indices
    .map((index): AnimatedCard => ({
      index,
      fromDepth: depthFrom(index, top) < DECK_VISIBLE ? depthFrom(index, top) : null,
      toDepth: depthFrom(index, target),
      role: direction === "next" && index === top ? "leaving" : direction === "prev" && index === target ? "returning" : "resting",
    }))
    .sort((a, b) => a.toDepth - b.toDepth);
}

/** Input is ignored while an animation runs, so quick presses can't skip a photo or desync the counter. */
export const isLocked = (animation: { direction: Direction } | null): boolean => animation !== null;

/** Where a card enters from for Previous: off to the right, tilted and invisible. */
export const ENTER_FROM = { xShare: 1.1, rotate: 8, opacity: 0 } as const;

/** Where the top card ends up when it flies off: well past the edge, tilted, and faded. */
export function flyOffTransform(direction: 1 | -1, width: number): { x: number; rotate: number; opacity: number } {
  return { x: direction * width * 1.4, rotate: direction * 18, opacity: 0 };
}
