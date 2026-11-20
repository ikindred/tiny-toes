// The loose "pile of prints" look, shared by the Diary list stack and the entry deck. The tilt and offset of a print
// come from a hash of its seed (the photo's storage path) and its depth, never from Math.random, so a pile looks
// random per entry but is identical on every render, reload and device (and hydration always matches).

export interface StackPose { rotate: number; x: number; y: number; scale: number; opacity: number }

/** 32-bit FNV-1a hash of a string. */
export function hashString(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/** A seeded generator of numbers in [0, 1): mulberry32. */
function generator(seed: string, salt: string): () => number {
  let state = hashString(`${seed}|${salt}`);
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const between = (random: number, low: number, high: number) => low + (high - low) * random;
const round = (value: number) => Math.round(value * 100) / 100;

export const TOP_TILT_MAX = 1.5;
export const BEHIND_TILT_MIN = 2;
export const BEHIND_TILT_MAX = 7;
/** Tilts of the first two cards behind the top one differ by at least this many degrees. */
const MIN_TILT_GAP = 1.5;
export const BEHIND_OPACITY = 0.85;

const magnitudeAt = (seed: string, depth: number): number =>
  between(generator(seed, `tilt${depth}`)(), BEHIND_TILT_MIN, BEHIND_TILT_MAX);

/**
 * The pose of the print at `depth` (0 is the top). The top sits at a tiny tilt. Behind it every print leans between 2
 * and 7 degrees, never straight, and neighbours lean opposite ways by different amounts. Offsets and size shrink with depth.
 */
export function stackTransform(seed: string, depth: number): StackPose {
  if (depth <= 0) {
    return { rotate: round(between(generator(seed, "top")(), -TOP_TILT_MAX, TOP_TILT_MAX)), x: 0, y: 0, scale: 1, opacity: 1 };
  }
  const level = Math.min(depth, 2);
  const random = generator(seed, `pose${level}`);
  const startsLeft = hashString(seed) % 2 === 0;
  const sign = (level === 1) === startsLeft ? -1 : 1; // level 1 and level 2 always lean opposite ways
  let magnitude = magnitudeAt(seed, level);
  if (level === 2) {
    const first = magnitudeAt(seed, 1);
    if (Math.abs(magnitude - first) < MIN_TILT_GAP) magnitude = first + MIN_TILT_GAP <= BEHIND_TILT_MAX ? first + MIN_TILT_GAP : first - MIN_TILT_GAP;
  }
  return {
    rotate: round(sign * magnitude),
    x: round(between(random(), -8, 8)),
    y: round(between(random(), 6, 16)),
    scale: round(level === 1 ? between(random(), 0.94, 0.97) : between(random(), 0.9, 0.93)),
    opacity: depth > 2 ? 0 : BEHIND_OPACITY,
  };
}
