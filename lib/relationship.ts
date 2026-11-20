// How a member is related to the baby. One list and one validator, shared by onboarding, the invite form, the invite
// accept step and the Family page. No server imports, so client components can use it too.

export const RELATIONSHIPS = ["Mother", "Father", "Parent", "Guardian", "Other"] as const;
export type Relationship = (typeof RELATIONSHIPS)[number];

/** Parent is the neutral default and is preselected everywhere. */
export const DEFAULT_RELATIONSHIP: Relationship = "Parent";
export const MAX_RELATIONSHIP_LABEL = 40;

export const isRelationship = (value: string | null | undefined): value is Relationship =>
  value != null && (RELATIONSHIPS as readonly string[]).includes(value);

export interface RelationshipValue { relationship: Relationship; label: string | null }

export const RELATIONSHIP_MESSAGES = {
  invalid: "Choose how you're related to the baby.",
  labelTooLong: `Keep the label to ${MAX_RELATIONSHIP_LABEL} characters or fewer.`,
} as const;

/**
 * Validates what a form sent. "Other" may carry a short label (optional, trimmed); any other relationship drops the
 * label, so the database check (label only for Other) can never fail on a stray value. Throws a readable message.
 */
export function normalizeRelationship(relationship: string | null | undefined, label?: string | null): RelationshipValue {
  if (!isRelationship(relationship)) throw new Error(RELATIONSHIP_MESSAGES.invalid);
  if (relationship !== "Other") return { relationship, label: null };
  const trimmed = (label ?? "").trim();
  if (trimmed.length > MAX_RELATIONSHIP_LABEL) throw new Error(RELATIONSHIP_MESSAGES.labelTooLong);
  return { relationship, label: trimmed || null };
}

/** What a row shows: the label for Other ("Nanny"), otherwise the relationship; members from before it existed read Parent. */
export const relationshipText = (relationship: string | null | undefined, label?: string | null): string =>
  relationship === "Other" && label?.trim() ? label.trim() : isRelationship(relationship) ? relationship : DEFAULT_RELATIONSHIP;

/** The onboarding step's starting values: what is already known, otherwise Parent and the name left for the person to type. */
export function onboardingDefaults(existing?: { display_name?: string | null; relationship?: string | null; relationship_label?: string | null } | null) {
  const relationship = isRelationship(existing?.relationship) ? existing.relationship : DEFAULT_RELATIONSHIP;
  return {
    displayName: existing?.display_name?.trim() ?? "",
    relationship,
    label: relationship === "Other" ? existing?.relationship_label ?? "" : "",
  };
}
