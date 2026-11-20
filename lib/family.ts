// Who may edit or remove a family member. Pure; the same rules are enforced in the database (RLS policy and
// remove_member()), so these decide what the UI offers and give the server action a clear message first.

export interface MemberRuleInput { actorId: string; ownerId: string; targetId: string }

/** Any member edits their own name and relationship; the owner (the baby's creator) edits anyone's. */
export const canEditMember = ({ actorId, ownerId, targetId }: MemberRuleInput): boolean =>
  actorId === targetId || actorId === ownerId;

export type RemoveBlock = "is_owner" | "last_member" | "not_owner";

export const REMOVE_MESSAGES: Record<RemoveBlock, string> = {
  is_owner: "The person who created this diary can't be removed.",
  last_member: "The last member can't be removed.",
  not_owner: "Only the person who created this diary can remove other members.",
};

export type RemoveDecision = { ok: true } | { ok: false; reason: RemoveBlock; message: string };

/**
 * The owner removes other members; nobody removes the owner; the last remaining member can't be removed. A member who
 * isn't the owner may remove only themselves (leave).
 */
export function removeDecision({ actorId, ownerId, targetId, memberCount }: MemberRuleInput & { memberCount: number }): RemoveDecision {
  const block = (reason: RemoveBlock): RemoveDecision => ({ ok: false, reason, message: REMOVE_MESSAGES[reason] });
  if (targetId === ownerId) return block("is_owner");
  if (actorId !== ownerId && actorId !== targetId) return block("not_owner");
  if (memberCount <= 1) return block("last_member");
  return { ok: true };
}

/** The database's error codes from remove_member(), as the same messages. */
export function removeErrorMessage(error: { message: string }): string {
  const code = (Object.keys(REMOVE_MESSAGES) as RemoveBlock[]).find((c) => error.message.includes(c));
  return code ? REMOVE_MESSAGES[code] : "Couldn't remove this person. Please try again.";
}

/** Sheet copy for the confirmation step. */
export const removeQuestion = (name: string): string => `Remove ${name}?`;
export const REMOVE_WARNING = "They will lose access immediately. Their notes stay in the diary.";
