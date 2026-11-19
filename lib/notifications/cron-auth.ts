import { createHash, timingSafeEqual } from "node:crypto";

const sha256 = (value: string) => createHash("sha256").update(value, "utf8").digest();

/**
 * True only for `Authorization: Bearer <secret>`. Both sides are hashed first so the comparison is constant
 * time and length-independent. An empty or missing secret never authorizes anything.
 */
export function isCronAuthorized(authorizationHeader: string | null, secret: string | undefined): boolean {
  if (!secret || !authorizationHeader) return false;
  const match = /^Bearer (.+)$/.exec(authorizationHeader);
  if (!match) return false;
  return timingSafeEqual(sha256(match[1]), sha256(secret));
}
