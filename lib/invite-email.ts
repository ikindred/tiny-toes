import { INVITE_TTL_DAYS } from "./invite-shared.ts";
import { renderEmail } from "./email-template.ts";

/** The invitation email. All user-supplied values go through `paragraphs`, which escapes them. */
export function buildInviteEmail({ inviterName, babyName, relationship, inviteLink }: {
  inviterName: string; babyName: string; relationship: string; inviteLink: string;
}): { subject: string; html: string; text: string } {
  const subject = `${inviterName} invited you to join ${babyName}'s Tiny Toes diary`;
  const { html, text } = renderEmail({
    title: `Join ${babyName}'s diary`,
    preheader: `${inviterName} invited you as ${relationship}.`,
    paragraphs: [
      `${inviterName} invited you to join ${babyName}'s Tiny Toes diary as ${relationship}.`,
      `Tiny Toes is where you both keep memories, health notes and growth in one place. This invitation expires in ${INVITE_TTL_DAYS} days.`,
    ],
    ctaLabel: "Accept invitation",
    ctaUrl: inviteLink,
    footerNote: "If you weren't expecting this, you can safely ignore this email.",
  });
  return { subject, html, text };
}
