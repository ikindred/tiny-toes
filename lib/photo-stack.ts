// The little stack of prints on a diary card, and the lightbox's index maths. Pure.
// The tilts themselves come from stackTransform (lib/stack-transform.ts), shared with the entry deck.

export const STACK_MAX = 3;

export interface StackItem { /** which photo (0 is the top print) */ index: number; /** stacking order: higher is in front */ z: number }
export interface StackLayout { items: StackItem[]; badge: string | null }

/** Up to three prints, and a "+N" badge for the rest. */
export function stackLayout(photoCount: number): StackLayout {
  const shown = Math.min(Math.max(photoCount, 0), STACK_MAX);
  return {
    items: Array.from({ length: shown }, (_, index) => ({ index, z: shown - index })),
    badge: photoCount > STACK_MAX ? `+${photoCount - STACK_MAX}` : null,
  };
}

// ---- Lightbox ----

/** "2 / 6" for the zero-based index. */
export const slideCounter = (index: number, count: number): string => `${clampIndex(index, count) + 1} / ${count}`;

export const clampIndex = (index: number, count: number): number => Math.min(Math.max(index, 0), Math.max(count - 1, 0));

/** Next or previous in the lightbox, wrapping around at the ends. */
export const stepIndex = (index: number, delta: number, count: number): number =>
  count <= 0 ? 0 : (((index + delta) % count) + count) % count;
