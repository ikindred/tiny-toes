"use server";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { invitePath, isInviteToken } from "@/lib/safe-next";
import { normalizeRelationship } from "@/lib/relationship";

export interface AcceptState { error?: string }

const GENERIC_ERROR = "Couldn't accept the invitation. Please try again.";
const CODE_MESSAGES: Record<string, string> = {
  email_mismatch: "This invitation was sent to a different email address. Sign out and use the invited address.",
  email_unconfirmed: "Please confirm your email address first, then open the invitation link again.",
  not_authenticated: "Please sign in to accept the invitation.",
};

/** Accepts the invite as the signed-in user. The database checks the email match; success lands on Today. */
export async function acceptInvite(_: AcceptState, f: FormData): Promise<AcceptState> {
  const token = String(f.get("token") ?? "");
  if (!isInviteToken(token)) redirect("/");

  let confirmed;
  try {
    confirmed = normalizeRelationship(String(f.get("relationship") ?? ""), String(f.get("relationship_label") ?? ""));
  } catch (e) {
    return { error: e instanceof Error ? e.message : GENERIC_ERROR };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("accept_invite", {
    raw_token: token, display_name: String(f.get("display_name") ?? ""),
    p_relationship: confirmed.relationship, p_label: confirmed.label,
  });
  if (error) return { error: GENERIC_ERROR };

  const result = data as { ok?: boolean; code?: string } | null;
  if (result?.ok) redirect("/");
  // Dead links all look the same: send her back to the page, which shows the one generic message.
  if (result?.code === "invalid") redirect(invitePath(token));
  return { error: (result?.code && CODE_MESSAGES[result.code]) || GENERIC_ERROR };
}
