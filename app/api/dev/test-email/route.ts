import { sendEmail } from "@/lib/email";
import { buildTestEmail } from "@/lib/email-test-message";

/** Development only: sends the test email to EMAIL_TEST_TO. It does not exist in production (404). */
export async function GET() {
  if (process.env.NODE_ENV === "production") return new Response(null, { status: 404 });

  const to = process.env.EMAIL_TEST_TO?.trim();
  if (!to) return Response.json({ ok: false, error: "EMAIL_TEST_TO is not set" }, { status: 400 });

  const appUrl = process.env.NEXT_PUBLIC_APP_URL?.trim() || "http://localhost:3000";
  const result = await sendEmail({ to, ...buildTestEmail(appUrl) });
  return Response.json(result, { status: result.ok ? 200 : 502 });
}
