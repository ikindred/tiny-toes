// Validates the `next` redirect parameter used after login / sign-out. Pure and dependency-free, so the
// proxy, server actions and tests can all use it. Only "/" and an invite link are allowed: no open redirects.

const INVITE_TOKEN_PATTERN = "[A-Za-z0-9_-]{20,128}";
const INVITE_PATH = new RegExp(`^/invite/${INVITE_TOKEN_PATTERN}$`);
const MAX_NEXT_LENGTH = 200;

export const isInviteToken = (value: string): boolean => new RegExp(`^${INVITE_TOKEN_PATTERN}$`).test(value);

/** Returns `raw` if it is "/" or exactly /invite/<token>; otherwise null. Rejects //, backslashes, schemes, query strings. */
export function safeNextPath(raw: string | null | undefined): string | null {
  if (typeof raw !== "string" || raw.length > MAX_NEXT_LENGTH) return null;
  if (raw === "/") return "/";
  return INVITE_PATH.test(raw) ? raw : null;
}

export const invitePath = (token: string): string => `/invite/${token}`;
