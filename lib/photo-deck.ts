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

export interface CardPose { scale: number; y: number; rotate: number }

// Resting poses: the top card is full size; the two behind are smaller, lower and tilted so their edges peek out.
const POSES: readonly CardPose[] = [
  { scale: 1, y: 0, rotate: 0 },
  { scale: 0.95, y: 9, rotate: -3 },
  { scale: 0.9, y: 18, rotate: 2.5 },
];

const lerp = (from: number, to: number, t: number) => from + (to - from) * t;

/** A card's pose at a depth. While the top card is dragged (progress 0 to 1) each card behind moves toward the pose in front of it. */
export function cardPose(depth: number, progress = 0): CardPose {
  const here = POSES[Math.min(depth, POSES.length - 1)];
  if (depth === 0) return here;
  const ahead = POSES[Math.min(depth - 1, POSES.length - 1)];
  return { scale: lerp(here.scale, ahead.scale, progress), y: lerp(here.y, ahead.y, progress), rotate: lerp(here.rotate, ahead.rotate, progress) };
}

/** Where the top card ends up when it flies off: well past the edge, tilted, and faded. */
export function flyOffTransform(direction: 1 | -1, width: number): { x: number; rotate: number; opacity: number } {
  return { x: direction * width * 1.4, rotate: direction * 18, opacity: 0 };
}
