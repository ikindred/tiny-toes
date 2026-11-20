// The little stack of prints on a diary card, and the swipe carousel's index maths. Pure.

export const STACK_MAX = 3;

export interface StackItem { index: number; rotate: number; x: number; y: number; z: number }
export interface StackLayout { items: StackItem[]; badge: string | null }

// The top print is nearly straight and clear; those behind lean the other way and peek out at the sides.
const POSES: Record<number, readonly Omit<StackItem, "index" | "z">[]> = {
  1: [{ rotate: -1.5, x: 0, y: 0 }],
  2: [{ rotate: 2, x: 6, y: 0 }, { rotate: -7, x: -8, y: 3 }],
  3: [{ rotate: -2, x: 0, y: 0 }, { rotate: 7, x: 12, y: 3 }, { rotate: -8, x: -12, y: 4 }],
};

/** Up to three prints, and a "+N" badge for the rest. */
export function stackLayout(photoCount: number): StackLayout {
  const shown = Math.min(Math.max(photoCount, 0), STACK_MAX);
  if (shown === 0) return { items: [], badge: null };
  const items = POSES[shown].map((pose, index) => ({ index, z: shown - index, ...pose }));
  return { items, badge: photoCount > STACK_MAX ? `+${photoCount - STACK_MAX}` : null };
}

// ---- Carousel and lightbox ----

/** "2 / 6" for the zero-based index. */
export const slideCounter = (index: number, count: number): string => `${clampIndex(index, count) + 1} / ${count}`;

export const clampIndex = (index: number, count: number): number => Math.min(Math.max(index, 0), Math.max(count - 1, 0));

/** Which slide a scroll position is on (the nearest one), for the counter and dots. */
export const slideFromScroll = (scrollLeft: number, slideWidth: number, count: number): number =>
  slideWidth <= 0 ? 0 : clampIndex(Math.round(scrollLeft / slideWidth), count);

/** Next or previous in the lightbox, wrapping around at the ends. */
export const stepIndex = (index: number, delta: number, count: number): number =>
  count <= 0 ? 0 : (((index + delta) % count) + count) % count;
