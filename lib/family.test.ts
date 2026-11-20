import { test } from "node:test";
import assert from "node:assert/strict";
import { canEditMember, removeDecision, removeErrorMessage, REMOVE_MESSAGES } from "./family.ts";
import {
  DEFAULT_RELATIONSHIP, MAX_RELATIONSHIP_LABEL, RELATIONSHIPS, isRelationship, normalizeRelationship, onboardingDefaults, relationshipText,
} from "./relationship.ts";

const OWNER = "owner";
const MOM = "mom";
const DAD = "dad";

// ---- permissions ----

test("any member edits their own details; the owner edits anyone's; others can't", () => {
  assert.equal(canEditMember({ actorId: DAD, ownerId: OWNER, targetId: DAD }), true, "self");
  assert.equal(canEditMember({ actorId: OWNER, ownerId: OWNER, targetId: DAD }), true, "owner edits others");
  assert.equal(canEditMember({ actorId: OWNER, ownerId: OWNER, targetId: OWNER }), true);
  assert.equal(canEditMember({ actorId: DAD, ownerId: OWNER, targetId: MOM }), false, "a member editing another member");
});

test("the owner can remove other members", () => {
  assert.deepEqual(removeDecision({ actorId: OWNER, ownerId: OWNER, targetId: DAD, memberCount: 3 }), { ok: true });
  assert.deepEqual(removeDecision({ actorId: OWNER, ownerId: OWNER, targetId: DAD, memberCount: 2 }), { ok: true });
});

test("nobody can remove the owner, not even the owner", () => {
  for (const actorId of [OWNER, DAD]) {
    const result = removeDecision({ actorId, ownerId: OWNER, targetId: OWNER, memberCount: 3 });
    assert.deepEqual([result.ok, !result.ok && result.reason], [false, "is_owner"], actorId);
  }
});

test("the last remaining member can't be removed", () => {
  const result = removeDecision({ actorId: DAD, ownerId: OWNER, targetId: DAD, memberCount: 1 });
  assert.deepEqual([result.ok, !result.ok && result.reason, !result.ok && result.message], [false, "last_member", REMOVE_MESSAGES.last_member]);
});

test("a member who isn't the owner can't remove someone else, but can leave", () => {
  const other = removeDecision({ actorId: DAD, ownerId: OWNER, targetId: MOM, memberCount: 3 });
  assert.deepEqual([other.ok, !other.ok && other.reason], [false, "not_owner"]);
  assert.deepEqual(removeDecision({ actorId: DAD, ownerId: OWNER, targetId: DAD, memberCount: 3 }), { ok: true });
});

test("the database's error codes map to the same clear messages", () => {
  assert.equal(removeErrorMessage({ message: "is_owner" }), REMOVE_MESSAGES.is_owner);
  assert.equal(removeErrorMessage({ message: "ERROR: last_member" }), REMOVE_MESSAGES.last_member);
  assert.equal(removeErrorMessage({ message: "not_owner" }), REMOVE_MESSAGES.not_owner);
  assert.match(removeErrorMessage({ message: "connection reset" }), /Couldn't remove/);
});

// ---- relationship validation ----

test("the options are Mother, Father, Parent, Guardian, Other, with Parent as the default", () => {
  assert.deepEqual([...RELATIONSHIPS], ["Mother", "Father", "Parent", "Guardian", "Other"]);
  assert.equal(DEFAULT_RELATIONSHIP, "Parent");
  for (const bad of ["mother", "Aunt", "", null, undefined]) assert.equal(isRelationship(bad), false, String(bad));
});

test("Other keeps its label (trimmed) and may go without one; every other relationship drops a stray label", () => {
  assert.deepEqual(normalizeRelationship("Other", "  Nanny  "), { relationship: "Other", label: "Nanny" });
  assert.deepEqual(normalizeRelationship("Other", ""), { relationship: "Other", label: null }, "without a label");
  assert.deepEqual(normalizeRelationship("Other"), { relationship: "Other", label: null });
  assert.deepEqual(normalizeRelationship("Other", "   "), { relationship: "Other", label: null });
  assert.deepEqual(normalizeRelationship("Mother", "Nanny"), { relationship: "Mother", label: null });
  assert.deepEqual(normalizeRelationship("Parent"), { relationship: "Parent", label: null });
});

test("an unknown relationship or an over-long label is refused with a message", () => {
  assert.throws(() => normalizeRelationship("Uncle"), /Choose how/);
  assert.throws(() => normalizeRelationship(null), /Choose how/);
  assert.throws(() => normalizeRelationship("Other", "x".repeat(MAX_RELATIONSHIP_LABEL + 1)), /40 characters/);
  assert.doesNotThrow(() => normalizeRelationship("Other", "x".repeat(MAX_RELATIONSHIP_LABEL)));
});

test("how a member reads on the Family page: the label for Other, Parent for members from before", () => {
  assert.equal(relationshipText("Other", "Nanny"), "Nanny");
  assert.equal(relationshipText("Other", null), "Other");
  assert.equal(relationshipText("Mother", null), "Mother");
  assert.equal(relationshipText(null), "Parent");
  assert.equal(relationshipText("Aunt"), "Parent");
});

// ---- onboarding defaults ----

test("onboarding preselects Parent with an empty name, and keeps what is already known", () => {
  assert.deepEqual(onboardingDefaults(null), { displayName: "", relationship: "Parent", label: "" });
  assert.deepEqual(onboardingDefaults({}), { displayName: "", relationship: "Parent", label: "" });
  assert.deepEqual(onboardingDefaults({ display_name: " Mama ", relationship: "Mother" }), { displayName: "Mama", relationship: "Mother", label: "" });
  assert.deepEqual(onboardingDefaults({ display_name: "Ate", relationship: "Other", relationship_label: "Aunt" }), { displayName: "Ate", relationship: "Other", label: "Aunt" });
  assert.equal(onboardingDefaults({ relationship: "bogus" }).relationship, "Parent");
});
