// Invite helpers with no Node or server imports, so client components can use them too.

export const RELATIONSHIPS = ["Mother", "Father", "Guardian", "Other"] as const;
export type Relationship = (typeof RELATIONSHIPS)[number];

export const isRelationship = (value: string | null | undefined): value is Relationship =>
  value != null && (RELATIONSHIPS as readonly string[]).includes(value);

export const INVITE_TTL_DAYS = 7;
export const MAX_PENDING_INVITES = 3;
export const MAX_INVITES_PER_DAY = 10;
export const RESEND_COOLDOWN_MS = 60_000;

const DAY_MS = 24 * 60 * 60 * 1000;
export const inviteExpiryFrom = (nowMs: number): Date => new Date(nowMs + INVITE_TTL_DAYS * DAY_MS);

export type InviteStatus = "accepted" | "revoked" | "expired" | "pending";

interface InviteDates { accepted_at: string | null; revoked_at: string | null; expires_at: string }

/** Accepted wins over revoked, which wins over expired. */
export function inviteStatus(invite: InviteDates, nowMs: number): InviteStatus {
  if (invite.accepted_at) return "accepted";
  if (invite.revoked_at) return "revoked";
  if (new Date(invite.expires_at).getTime() <= nowMs) return "expired";
  return "pending";
}

/** Whole days left, rounded up ("expires in 1 day" until it actually expires); 0 once expired. */
export function daysLeft(expiresAt: string, nowMs: number): number {
  const remaining = new Date(expiresAt).getTime() - nowMs;
  return remaining <= 0 ? 0 : Math.ceil(remaining / DAY_MS);
}

/** Reads the clock itself, so render code never calls Date.now(). */
export const daysLeftNow = (expiresAt: string): number => daysLeft(expiresAt, Date.now());
export const statusNow = (invite: InviteDates): InviteStatus => inviteStatus(invite, Date.now());

/** "wife@example.com" -> "w***@e***.com" ("a@b.co.uk" -> "a***@b***.co.uk"). */
export function maskEmail(email: string): string {
  const at = email.lastIndexOf("@");
  if (at < 1 || at === email.length - 1) return "***";
  const local = email.slice(0, at);
  const domain = email.slice(at + 1);
  const firstDot = domain.indexOf(".");
  const maskedDomain = firstDot < 1 ? `${domain[0]}***` : `${domain[0]}***${domain.slice(firstDot)}`;
  return `${local[0]}***@${maskedDomain}`;
}

export const normalizeEmail = (value: string): string => value.trim().toLowerCase();

export const inviteUrl = (appUrl: string, token: string): string => `${appUrl.replace(/\/+$/, "")}/invite/${token}`;

const DB_ERROR_MESSAGES: Record<string, string> = {
  invite_limit_pending: `You already have ${MAX_PENDING_INVITES} pending invitations. Revoke one or wait for it to expire.`,
  invite_limit_daily: `You've reached the limit of ${MAX_INVITES_PER_DAY} invitations in 24 hours. Please try again tomorrow.`,
};
const DUPLICATE_PENDING = "That address already has a pending invitation. Use Resend on it instead.";
const GENERIC_INVITE_ERROR = "Couldn't create the invitation. Please try again.";

/** Turns a database error (PostgREST message or SQLSTATE) into text that's safe and clear to show. */
export function inviteErrorMessage(error: { message?: string; code?: string }): string {
  const message = error.message ?? "";
  const coded = Object.keys(DB_ERROR_MESSAGES).find((code) => message.includes(code));
  if (coded) return DB_ERROR_MESSAGES[coded];
  if (error.code === "23505") return DUPLICATE_PENDING;
  return GENERIC_INVITE_ERROR;
}
