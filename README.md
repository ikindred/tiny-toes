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

## Notification emails (appointments and medications)
A cron route, `app/api/cron/notify/route.ts`, emails every baby member when an appointment or a medication dose is due (and
when a dose is still not marked Given after a delay). Each parent turns kinds on or off under **Notifications** (`/settings`).
It reuses `sendEmail` and `renderEmail`; the kinds live in `lib/notifications/registry.ts`.

Environment variables (names only; add real values to `.env.local` yourself, and to Vercel for Production and Preview):
```
CRON_SECRET=<a long random string, e.g. from: openssl rand -hex 32>
SUPABASE_SERVICE_ROLE_KEY=<Supabase -> Project Settings -> API Keys -> secret key>
```
`SUPABASE_SERVICE_ROLE_KEY` bypasses row-level security: server only, never `NEXT_PUBLIC_`, never committed.

Test locally (needs the dev server running; `dry=1` sends and logs nothing):
```
curl -H "Authorization: Bearer $CRON_SECRET" "localhost:3000/api/cron/notify?dry=1"
```
To test birthdays or milk without waiting, add `asOf` (an ISO time). It only works together with `dry=1`; a real run always
uses the real clock. For example, 08:05 Manila time on a monthly birthday:
```
curl -H "Authorization: Bearer $CRON_SECRET" "localhost:3000/api/cron/notify?dry=1&asOf=2026-12-19T00:05:00Z"
```
The dry report lists one item per kind with the baby, the dedupe key and the recipient count (never addresses), plus how many
were skipped by preference.

Kinds: appointment reminders, medication due, missed medication, monthly birthdays (months 1 to 11, 08:00 Manila time on the
day-of-month, or the last day of a shorter month), yearly birthday (every birthday from the first; Feb 29 babies use Feb 28 in
non-leap years) and milk expiring (about 30 minutes before open milk's discard-by time; freezer stock is skipped).
Each parent controls these under **Notifications** (`/settings/notifications`).

Without the correct bearer secret the route answers 401. A real run (without `?dry=1`) emails whatever is due in the last 15
minutes; running it twice sends nothing new, because each reminder is claimed in `notification_log` before it is sent.

### Scheduled notifications
Nothing runs until the app is deployed. Vercel Hobby cron is once a day, so use Supabase `pg_cron` + `pg_net` instead.
Run this **once, manually, in the Supabase SQL Editor after deploying** (replace the two placeholders with your deployed URL and
`CRON_SECRET`). Do **not** save the snippet in the editor, and never commit a real secret:

```sql
create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.schedule(
  'tiny-toes-notify',
  '*/5 * * * *',
  $$
  select net.http_post(
    url := '<APP_URL>/api/cron/notify',
    headers := jsonb_build_object('Authorization', 'Bearer <CRON_SECRET>', 'Content-Type', 'application/json'),
    body := '{}'::jsonb
  );
  $$
);
```

To stop it: `select cron.unschedule('tiny-toes-notify');`

Diagnostics:
```sql
select jobid, jobname, schedule, active from cron.job;
select status, return_message, start_time from cron.job_run_details order by start_time desc limit 10;
select id, status_code, created from net._http_response order by created desc limit 10;
```

## Notes
- Free Supabase projects pause after ~1 week idle and have no backups; consider Pro once you rely on it.
- Photos are compressed client-side (~0.5 MB, max 1920px) before upload.
- Not done yet: push notifications for med reminders, offline mode, editing existing records.
