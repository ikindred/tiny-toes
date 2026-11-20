import { test } from "node:test";
import assert from "node:assert/strict";
import { generateToken, hashToken } from "./invite-token.ts";
import { invitePath, isInviteToken, safeNextPath } from "./safe-next.ts";
import {
  daysLeft, inviteErrorMessage, inviteExpiryFrom, inviteStatus, inviteUrl, isRelationship, maskEmail, normalizeEmail,
} from "./invite-shared.ts";
import { buildInviteEmail } from "./invite-email.ts";

const NOW = Date.parse("2026-11-19T12:00:00.000Z");
const iso = (offsetMs: number) => new Date(NOW + offsetMs).toISOString();
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

// --- token hashing -------------------------------------------------------------------------------------------

test("hashToken is SHA-256 hex (known vector) and deterministic", () => {
  assert.equal(hashToken("abc"), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  assert.equal(hashToken("abc"), hashToken("abc"));
  assert.match(hashToken("anything"), /^[0-9a-f]{64}$/);
  assert.notEqual(hashToken("abc"), hashToken("abd"));
  assert.notEqual(hashToken("abc"), "abc", "the hash never equals the raw token");
});

test("generateToken makes 43-char base64url tokens from 32 random bytes, all different", () => {
  const seen = new Set<string>();
  for (let i = 0; i < 500; i++) {
    const token = generateToken();
    assert.match(token, /^[A-Za-z0-9_-]{43}$/);
    assert.equal(Buffer.from(token, "base64url").length, 32);
    assert.ok(isInviteToken(token));
    seen.add(token);
  }
  assert.equal(seen.size, 500);
});

// --- email masking -------------------------------------------------------------------------------------------

test("maskEmail hides all but the first character of the name and domain", () => {
  assert.equal(maskEmail("wife@example.com"), "w***@e***.com");
  assert.equal(maskEmail("a@b.co.uk"), "a***@b***.co.uk");
  assert.equal(maskEmail("first.last+tag@sub.example.org"), "f***@s***.example.org");
  assert.equal(maskEmail("x@localhost"), "x***@l***");
});

test("maskEmail never reveals the rest of the address and survives odd input", () => {
  const masked = maskEmail("secretname@hiddenhost.com");
  assert.ok(!masked.includes("ecretname") && !masked.includes("iddenhost"));
  for (const bad of ["", "no-at-sign", "@nolocal.com", "trailing@"]) assert.equal(maskEmail(bad), "***", bad);
});

test("normalizeEmail trims and lowercases", () => {
  assert.equal(normalizeEmail("  Wife@Example.COM \n"), "wife@example.com");
});

// --- next param validator ------------------------------------------------------------------------------------

const TOKEN = generateToken();

test("safeNextPath accepts only '/' and a well-formed invite path", () => {
  assert.equal(safeNextPath("/"), "/");
  assert.equal(safeNextPath(`/invite/${TOKEN}`), `/invite/${TOKEN}`);
  assert.equal(safeNextPath(invitePath(TOKEN)), `/invite/${TOKEN}`);
});

test("safeNextPath rejects open-redirect attempts and everything else", () => {
  const bad: Array<string | null | undefined> = [
    "//evil.com", "//evil.com/invite/" + TOKEN, "/\\evil.com", "\\\\evil.com", "/\\/evil.com",
    "https://evil.com", "http://evil.com/invite/" + TOKEN, "HTTP://evil.com", "http:evil.com", "javascript:alert(1)",
    "data:text/html,hi", "evil.com", "///", "%2F%2Fevil.com", "/%2Fevil.com", "/invite/%2F%2Fevil.com",
    "/invite/../login", "/invite//evil.com", "/invite/", "/invite/abc", `/invite/${TOKEN}/`, `/invite/${TOKEN}?x=1`,
    `/invite/${TOKEN}#frag`, `/invite/${TOKEN}\n`, ` /invite/${TOKEN}`, `/invite/${TOKEN} `, "/login", "/diary", "/api/x",
    "/invite/" + "a".repeat(129), "", " ", null, undefined, "/" + "a".repeat(500),
  ];
  for (const value of bad) assert.equal(safeNextPath(value), null, String(value));
});

test("isInviteToken enforces the token shape", () => {
  assert.equal(isInviteToken(TOKEN), true);
  assert.equal(isInviteToken("short"), false);
  assert.equal(isInviteToken(`${TOKEN}!`), false);
  assert.equal(isInviteToken("../".repeat(10)), false);
});

// --- invite status -------------------------------------------------------------------------------------------

test("inviteStatus: pending, expired, revoked and accepted, with the right precedence", () => {
  const live = { accepted_at: null, revoked_at: null, expires_at: iso(2 * DAY) };
  assert.equal(inviteStatus(live, NOW), "pending");
  assert.equal(inviteStatus({ ...live, expires_at: iso(1) }, NOW), "pending");
  assert.equal(inviteStatus({ ...live, expires_at: iso(0) }, NOW), "expired", "expires exactly now");
  assert.equal(inviteStatus({ ...live, expires_at: iso(-1) }, NOW), "expired");
  assert.equal(inviteStatus({ ...live, revoked_at: iso(-HOUR) }, NOW), "revoked");
  assert.equal(inviteStatus({ ...live, accepted_at: iso(-HOUR) }, NOW), "accepted");
  assert.equal(inviteStatus({ accepted_at: iso(-HOUR), revoked_at: iso(-HOUR), expires_at: iso(-DAY) }, NOW), "accepted");
  assert.equal(inviteStatus({ ...live, revoked_at: iso(-HOUR), expires_at: iso(-DAY) }, NOW), "revoked");
});

test("daysLeft rounds up, is 0 once expired, and a fresh invite has 7 days", () => {
  assert.equal(daysLeft(iso(7 * DAY), NOW), 7);
  assert.equal(daysLeft(iso(6 * DAY + 1), NOW), 7);
  assert.equal(daysLeft(iso(DAY), NOW), 1);
  assert.equal(daysLeft(iso(HOUR), NOW), 1);
  assert.equal(daysLeft(iso(0), NOW), 0);
  assert.equal(daysLeft(iso(-DAY), NOW), 0);
  assert.equal(inviteExpiryFrom(NOW).getTime() - NOW, 7 * DAY);
});

// --- error mapping and misc ----------------------------------------------------------------------------------

test("database limits and duplicates map to clear text", () => {
  assert.match(inviteErrorMessage({ message: "invite_limit_pending" }), /3 pending invitations/);
  assert.match(inviteErrorMessage({ message: "P0001: invite_limit_daily" }), /10 invitations in 24 hours/);
  assert.match(inviteErrorMessage({ code: "23505", message: "duplicate key value" }), /already has a pending invitation/);
  assert.match(inviteErrorMessage({ message: "permission denied for table x" }), /Couldn't create/);
  assert.ok(!inviteErrorMessage({ message: "permission denied for table x" }).includes("permission"));
});

test("relationship labels and invite URLs", () => {
  for (const label of ["Mother", "Father", "Parent", "Guardian", "Other"]) assert.equal(isRelationship(label), true);
  for (const bad of ["mother", "Aunt", "", null, undefined]) assert.equal(isRelationship(bad), false, String(bad));
  assert.equal(inviteUrl("https://app.example.com/", "tok"), "https://app.example.com/invite/tok");
  assert.equal(inviteUrl("http://localhost:3000", "tok"), "http://localhost:3000/invite/tok");
});

// --- invite email --------------------------------------------------------------------------------------------

test("the invite email escapes user-supplied names and shows the link, expiry and ignore note", () => {
  const link = `https://app.example.com/invite/${TOKEN}`;
  const { subject, html, text } = buildInviteEmail({
    inviterName: `Mama <script>alert(1)</script>`, babyName: `Kyra "Bri" & Co`, relationship: "Mother", inviteLink: link,
  });
  assert.ok(!html.includes("<script>"), "no raw script from a name");
  assert.ok(html.includes("&lt;script&gt;") && html.includes("&quot;Bri&quot; &amp; Co"));
  assert.equal(html.split(`href="${link}"`).length - 1, 2, "button and plain link");
  assert.ok(html.includes("expires in 7 days"));
  assert.ok(html.includes("If you weren&#39;t expecting this, you can safely ignore this email."));
  assert.ok(text.includes(link) && text.includes("expires in 7 days") && text.includes("weren't expecting this"));
  assert.ok(subject.includes(`Kyra "Bri" & Co's Tiny Toes diary`), "subject is plain text, not HTML");
  assert.ok(subject.includes("invited you to join"));
});
