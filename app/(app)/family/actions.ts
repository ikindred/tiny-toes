"use server";
import { revalidatePath } from "next/cache";
import { requireBabyFresh as requireBaby } from "@/lib/baby";
import { sendEmail } from "@/lib/email";
import { getAppUrl } from "@/lib/app-url";
import { generateToken, hashToken } from "@/lib/invite-token";
import { buildInviteEmail } from "@/lib/invite-email";
import { isValidEmail } from "@/lib/email-text";
import {
  RESEND_COOLDOWN_MS, inviteErrorMessage, inviteExpiryFrom, inviteUrl, isRelationship, normalizeEmail,
} from "@/lib/invite-shared";

export type InviteState =
  | { status: "idle" }
  | { status: "error"; message: string }
  | { status: "sent"; url: string; email: string; emailSent: boolean; message: string };

type Supabase = Awaited<ReturnType<typeof requireBaby>>["supabase"];

const fail = (message: string): InviteState => ({ status: "error", message });

async function inviterName(supabase: Supabase, babyId: string, userId: string): Promise<string> {
  const { data } = await supabase.from("baby_members").select("display_name")
    .eq("baby_id", babyId).eq("user_id", userId).maybeSingle();
  return data?.display_name?.trim() || "A parent";
}

/** Emails the invite. The invite already exists, so an email failure is reported calmly and the link stays usable. */
async function deliver(args: {
  to: string; inviter: string; babyName: string; relationship: string; url: string;
}): Promise<{ emailSent: boolean; message: string }> {
  const result = await sendEmail({
    to: args.to,
    ...buildInviteEmail({ inviterName: args.inviter, babyName: args.babyName, relationship: args.relationship, inviteLink: args.url }),
  });
  if (result.ok) return { emailSent: true, message: `Invitation emailed to ${args.to}. You can also copy the link below.` };
  return {
    emailSent: false,
    message: `The invitation is ready, but the email didn't go through (${result.error}) Copy the link below and send it to ${args.to} yourself.`,
  };
}

export async function sendInvite(_: InviteState, f: FormData): Promise<InviteState> {
  const { supabase, user, baby } = await requireBaby();
  const email = normalizeEmail(String(f.get("email") ?? ""));
  const relationship = String(f.get("relationship") ?? "");
  if (!isValidEmail(email)) return fail("Enter a valid email address.");
  if (!isRelationship(relationship)) return fail("Choose how this person is related to the baby.");

  const { data: isMember, error: memberError } = await supabase.rpc("email_is_member", { p_baby: baby.id, p_email: email });
  if (memberError) return fail("Couldn't check the family list. Please try again.");
  if (isMember) return fail(`That person is already part of ${baby.name}'s family.`);

  // The raw token lives only in memory, the link and the email; the database gets its hash.
  const token = generateToken();
  const { error } = await supabase.from("invitations").insert({
    baby_id: baby.id, email, relationship, token_hash: hashToken(token),
  });
  if (error) return fail(inviteErrorMessage(error));

  const url = inviteUrl(await getAppUrl(), token);
  const sent = await deliver({ to: email, inviter: await inviterName(supabase, baby.id, user.id), babyName: baby.name, relationship, url });
  revalidatePath("/family");
  return { status: "sent", url, email, ...sent };
}

/** Rotates the token (the old link dies), extends the expiry and emails the new link. */
export async function resendInvite(_: InviteState, f: FormData): Promise<InviteState> {
  const { supabase, user, baby } = await requireBaby();
  const id = String(f.get("id") ?? "");

  const { data: invite } = await supabase.from("invitations")
    .select("id,email,relationship,sent_at,accepted_at,revoked_at").eq("id", id).maybeSingle();
  if (!invite || invite.accepted_at || invite.revoked_at) return fail("This invitation is no longer pending.");
  if (Date.now() - new Date(invite.sent_at).getTime() < RESEND_COOLDOWN_MS) {
    return fail("Please wait a minute before resending this invitation.");
  }

  const token = generateToken();
  const now = Date.now();
  const { data: updated, error } = await supabase.from("invitations")
    .update({ token_hash: hashToken(token), expires_at: inviteExpiryFrom(now).toISOString(), sent_at: new Date(now).toISOString() })
    .eq("id", id).is("accepted_at", null).is("revoked_at", null).select("id");
  if (error || !updated?.length) return fail("Couldn't resend the invitation. Please try again.");

  const url = inviteUrl(await getAppUrl(), token);
  const sent = await deliver({
    to: invite.email, inviter: await inviterName(supabase, baby.id, user.id), babyName: baby.name, relationship: invite.relationship, url,
  });
  revalidatePath("/family");
  return { status: "sent", url, email: invite.email, ...sent };
}

/** Kills the link. Used through the confirm dialog, which shows a generic error if this throws. */
export async function revokeInvite(f: FormData): Promise<void> {
  const { supabase } = await requireBaby();
  const id = String(f.get("id") ?? "");
  const { data, error } = await supabase.from("invitations")
    .update({ revoked_at: new Date().toISOString() })
    .eq("id", id).is("accepted_at", null).is("revoked_at", null).select("id");
  if (error) throw new Error(error.message);
  if (!data?.length) throw new Error("This invitation is no longer pending.");
  revalidatePath("/family");
}
