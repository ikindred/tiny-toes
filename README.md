# Tiny Toes

Next.js 16 PWA + Supabase (auth, Postgres, private photo storage). Two parents share one baby profile.

Features: diary (moments / milestones / concerns, with photos), measurements + growth charts,
doctor notes with attached photos/PDFs, medication schedules with a daily "Given ✓" log,
appointments, and `.ics` export (appointments + recurring med reminders) for Google/Apple Calendar.

## Setup
1. Create a Supabase project (free tier is fine to start).
2. SQL editor → run `supabase/schema.sql` (tables, RLS, RPCs, private `baby-media` bucket).
3. `cp .env.example .env.local` and fill `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY`.
4. Auth → Providers → Email. For quick testing, turn off "Confirm email".
5. `npm run dev` → sign up → create the baby profile. Second parent signs up and joins with the invite code shown in the header.
6. Deploy to Vercel with the same two env vars. On the phone: open the URL → Share → Add to Home Screen.

Optional env: `APP_TZ` (default `Asia/Manila`), `APP_TZ_OFFSET` (default `+08:00`, used when saving appointment times).

## Email setup
Emails (invitations, reminders) go through [Resend](https://resend.com) using one shared module, `lib/email.ts`
(`sendEmail`) with the branded template in `lib/email-template.ts`. It is server-only: never import it from a client component.

1. Create a Resend account and an API key (Resend dashboard → API Keys).
2. Add these lines to `.env.local` (this file is git-ignored; never put the key anywhere else or in chat):
   ```
   RESEND_API_KEY=<your Resend API key>
   EMAIL_FROM=Tiny Toes <onboarding@resend.dev>
   EMAIL_TEST_TO=<the email address your Resend account uses>
   NEXT_PUBLIC_APP_URL=http://localhost:3000
   ```
   `EMAIL_TEST_TO` is only used by the test email. `NEXT_PUBLIC_APP_URL` is the public site URL used in email links.
3. Run `npm run email:test`. It prints `ok <id>` and the email appears in your inbox and in the Resend dashboard's Emails list.
   In development you can also open `http://localhost:3000/api/dev/test-email` while signed in (it returns 404 in production).

Free-tier limit: without a verified domain, `onboarding@resend.dev` only delivers to your own Resend account address. Sending
to anyone else fails with a clear message, so the app always offers a copyable link as a fallback. To send to anyone, verify a
domain in Resend (Domains) and change `EMAIL_FROM` to an address on it, e.g. `Tiny Toes <hello@yourdomain.com>`. No code changes needed.

On Vercel (Project → Settings → Environment Variables), add the same variables for **Production and Preview**:
`RESEND_API_KEY`, `EMAIL_FROM`, `NEXT_PUBLIC_APP_URL` (your real site URL, e.g. `https://your-app.vercel.app`) and, if you want the test
script's address there too, `EMAIL_TEST_TO`. If `RESEND_API_KEY` or `EMAIL_FROM` is missing the app still runs; sending just
returns "Email is not configured".

## Notes
- Free Supabase projects pause after ~1 week idle and have no backups; consider Pro once you rely on it.
- Photos are compressed client-side (~0.5 MB, max 1920px) before upload.
- Not done yet: push notifications for med reminders, offline mode, editing existing records.
