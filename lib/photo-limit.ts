// The per-entry photo limit, one definition for the form, the server actions and the tests.

export const MAX_PHOTOS_PER_ENTRY = 10;

/** "3 / 10" */
export const photoCounterText = (count: number): string => `${count} / ${MAX_PHOTOS_PER_ENTRY}`;

/** Another photo may be added only while the entry holds fewer than the limit (older entries over it can only shrink). */
export const canAddPhoto = (currentCount: number): boolean => currentCount < MAX_PHOTOS_PER_ENTRY;

export interface SelectionPlan {
  /** How many of the chosen files to keep, in the order chosen */
  accepted: number;
  skipped: number;
  /** What to tell the person, or null when everything fit */
  message: string | null;
}

/** Applies the limit to a file selection: the first files that fit are accepted, and the rest are skipped with a clear message. */
export function planSelection(currentCount: number, selectedCount: number): SelectionPlan {
  const room = Math.max(0, MAX_PHOTOS_PER_ENTRY - currentCount);
  const accepted = Math.min(room, selectedCount);
  const skipped = selectedCount - accepted;
  if (skipped === 0) return { accepted, skipped, message: null };
  if (accepted === 0) {
    return { accepted, skipped, message: `This entry already has ${MAX_PHOTOS_PER_ENTRY} photos. Remove one to add another.` };
  }
  return {
    accepted, skipped,
    message: `Only ${MAX_PHOTOS_PER_ENTRY} photos fit in an entry, so ${accepted} ${accepted === 1 ? "was" : "were"} added and ${skipped} skipped.`,
  };
}

export type TotalCheck = { ok: true; finalCount: number } | { ok: false; finalCount: number; message: string };

/**
 * The server's rule for a save: the entry may not end up over the limit, except that an older entry which is already
 * over it may stay as it is or shrink, never grow.
 */
export function checkPhotoTotal({ before, removed, added }: { before: number; removed: number; added: number }): TotalCheck {
  const finalCount = before - removed + added;
  if (finalCount <= MAX_PHOTOS_PER_ENTRY || finalCount <= before) return { ok: true, finalCount };
  return {
    ok: false, finalCount,
    message: before > MAX_PHOTOS_PER_ENTRY
      ? `This entry already has more than ${MAX_PHOTOS_PER_ENTRY} photos, so photos can only be removed, not added.`
      : `An entry can hold up to ${MAX_PHOTOS_PER_ENTRY} photos. Remove ${finalCount - MAX_PHOTOS_PER_ENTRY} to save.`,
  };
}
