// When is open milk "about to expire"? The discard-by time itself is computed and stored by lib/milk.ts
// (computeDiscardBy -> quick_logs.discard_by); this only decides when to warn, so no storage rules are duplicated.
import type { MilkLocation } from "../milk.ts";

/** Warn this long before the discard-by time. */
export const MILK_EXPIRING_LEAD_MS = 30 * 60_000;

export interface MilkExpiryCandidate {
  discardBy: Date;
  location: MilkLocation | null;
  /** Finished or discarded already */
  isClosed: boolean;
}

/**
 * True for the window discard_by - 30 min <= now < discard_by. Closed entries and freezer stock (whose
 * discard-by is months away and is not an expiry alert) never qualify, and neither does anything past expiry.
 */
export function isMilkExpiringNow({ discardBy, location, isClosed }: MilkExpiryCandidate, now: Date): boolean {
  if (isClosed || location === "freezer") return false;
  const msLeft = discardBy.getTime() - now.getTime();
  return msLeft > 0 && msLeft <= MILK_EXPIRING_LEAD_MS;
}
