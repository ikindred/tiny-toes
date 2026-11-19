// Run with `npm run email:test` (Node reads .env.local via --env-file). Prints only "ok <id>" or a safe error,
// never the API key.
import { sendEmail } from "../lib/email-core.ts";
import { buildTestEmail } from "../lib/email-test-message.ts";

const to = process.env.EMAIL_TEST_TO?.trim();
if (!to) {
  console.error("EMAIL_TEST_TO is not set. Add it to .env.local (the address your Resend account uses).");
  process.exit(1);
}

const appUrl = process.env.NEXT_PUBLIC_APP_URL?.trim() || "http://localhost:3000";
const result = await sendEmail({ to, ...buildTestEmail(appUrl) });

if (result.ok) {
  console.log(`ok ${result.id}`);
} else {
  console.error(result.error);
  process.exitCode = 1;
}
