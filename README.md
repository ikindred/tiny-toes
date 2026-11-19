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

## Notes
- Free Supabase projects pause after ~1 week idle and have no backups; consider Pro once you rely on it.
- Photos are compressed client-side (~0.5 MB, max 1920px) before upload.
- Not done yet: push notifications for med reminders, offline mode, editing existing records.
