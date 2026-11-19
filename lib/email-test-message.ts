import { renderEmail } from "./email-template.ts";

export const TEST_EMAIL_SUBJECT = "Tiny Toes email is working";

/** The message sent by `npm run email:test` and the dev test route. */
export function buildTestEmail(appUrl: string): { subject: string; html: string; text: string } {
  const { html, text } = renderEmail({
    title: TEST_EMAIL_SUBJECT,
    preheader: "Your Resend setup can deliver email.",
    paragraphs: [
      "Good news: this message came through Resend, so Tiny Toes can send emails.",
      "Invitations and reminders will look just like this.",
    ],
    ctaLabel: "Open Tiny Toes",
    ctaUrl: appUrl,
    footerNote: "This is a test message. You can safely delete it.",
  });
  return { subject: TEST_EMAIL_SUBJECT, html, text };
}
