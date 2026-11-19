// Server-only token helpers (node:crypto). Never import from a client component.
// The raw token exists only in the email/link and in memory when created; the database stores only its hash.
import { createHash, randomBytes } from "node:crypto";

const TOKEN_BYTES = 32;

/** 32 random bytes as base64url (43 characters). */
export const generateToken = (): string => randomBytes(TOKEN_BYTES).toString("base64url");

/** SHA-256 hex of the token. Matches the hash the accept_invite / get_invite_preview functions compute in SQL. */
export const hashToken = (rawToken: string): string => createHash("sha256").update(rawToken, "utf8").digest("hex");
