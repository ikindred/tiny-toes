# Tiny Toes: Project Brief (handoff to Claude Code)

> Drop this at the repo root (as `CLAUDE.md`, or reference it from one). Status: v0 scaffold built and compiling, **not yet run against a live Supabase project**. We are in a brainstorm phase: do not start adding features until the open decisions below are settled with me.

## 1. What this is
A private baby diary for two parents (me + my wife). One shared baby profile.

Requested features:
- Upload photos with descriptions; log milestones and concerns
- Drop in doctor's notes (text + photo/PDF attachments)
- Schedule medications (recurring daily times) and log doses as given
- Appointments in a calendar (exportable to Google/Apple Calendar)
- Baby measurements (weight, height, head circumference) with growth charts

## 2. Decisions already made
| Area | Decision |
|---|---|
| Platform | Next.js PWA (installable on both phones via Add to Home Screen) |
| Backend | Supabase: Auth (email/password), Postgres, private Storage bucket |
| Users | Two parents, cloud-synced, shared baby via invite code |
| Calendar | In-app list + `.ics` export (appointments + recurring med events). No Google OAuth sync |
| Hosting | Vercel Hobby + Supabase Free to start. Supabase Pro (~$25/mo) is advised once real data is in (free projects pause after ~1 week idle, no backups) |
| Reminders | In-app "due / overdue" only. No push yet |
| Timezone | `APP_TZ` default `Asia/Manila`, `APP_TZ_OFFSET` default `+08:00` |

## 2b. Design direction (approved: "cute")
Soft pastel, sticker-style UI. Reference mockup: https://claude.ai/artifact/TmrdDBzEE12XVUXBUiCjy7 (5 phone screens, sample data) and already ported into the code.
- **Type:** Fredoka (headings, `font-display`) + Nunito (body), loaded via a Google Fonts `<link>` in `app/layout.tsx`.
- **Tokens** live in `app/globals.css` `@theme`: ground `#fff7f2`, ink `#3b2f3a`, berry `#c9356b` (buttons; white text passes 4.5:1), pastel tints blush / butter / mint / lav / sky, teal for "given".
- **Patterns:** big radii (26px cards), 2px warm borders with a raised bottom edge, pill buttons (min 44px tap targets), pastel icon bubbles per card (`Card` takes `icon` and `tone`), polaroid-style tilted photos, floating pill tab bar (`NavBar`), original cartoon baby avatar.
- **Rules:** no emoji as UI glyphs; every icon is inline SVG from `components/icons.tsx`. Keep text contrast at 4.5:1 or better; pastel fills are for backgrounds only.

## 3. Stack and gotchas
- **Next.js 16.4 / React 19 / Tailwind 4 / TypeScript.** This is NOT the Next.js in your training data. Read `node_modules/next/dist/docs/` before writing framework code (AGENTS.md says the same).
- `middleware.ts` is now **`proxy.ts`** (exports `proxy`). It refreshes the Supabase session and redirects unauthenticated users to `/login`.
- `cookies()`, `params`, `searchParams` are async.
- `cacheComponents` / `partialPrefetching` were **deliberately removed** from `next.config.ts`. Every page is per-user dynamic; leaving them on fails the build unless every page is wrapped in Suspense.
- Deps: `@supabase/supabase-js`, `@supabase/ssr`, `browser-image-compression`.

## 4. Layout
```
supabase/schema.sql          tables, RLS, RPCs (create_baby, join_baby), storage bucket + policies
proxy.ts                     auth gate + session refresh
lib/supabase/{server,client}.ts
lib/baby.ts                  requireBaby(), todayStr()/nowHHMM() in APP_TZ, ageLabel(), signUrls()
components/PhotoPicker.tsx   client-side compress + direct upload to Storage, hidden input carries paths
components/LineChart.tsx     dependency-free SVG chart
components/ui.tsx            Card, Field, Details, shared classNames
app/login, app/onboarding    auth + create/join baby
app/(app)/                   layout with bottom nav + pages: / (Today), diary, growth, health, calendar
app/(app)/actions.ts         all mutations as server actions (FormData in, revalidatePath out)
app/api/calendar.ics/route.ts  ICS export
```

## 5. Data model (summary)
`babies`, `baby_members` (membership = access), `entries` (kind: moment|milestone|concern, `photo_paths[]`, `resolved`), `measurements`, `doctor_notes` (`file_paths[]`), `medications` (`times[]` as "HH:MM", start/end, `active`), `med_logs` (unique per med + date + time), `appointments` (`starts_at timestamptz`).

Security model: every table has RLS via `is_member(baby_id)` (security definer, avoids recursion). Storage bucket `baby-media` is private; object path convention is `<baby_id>/<uuid>.<ext>`; reads use signed URLs (1h). Baby creation and joining go through RPCs because `baby_members` has no direct insert policy.

## 6. Known gaps
- No edit for existing records (add/delete only)
- No push notifications; no offline mode
- Delete has no confirm step
- `.ics` is a one-off download, not a subscribable feed
- Meds are "daily at fixed times" only: no weekly/PRN/as-needed, no dose-interval rules
- Dashboard hardcodes `Asia/Manila` in a couple of `toLocaleString` calls instead of using `TZ`
- No tests; auth confirm-email flow untested (turn off "Confirm email" in Supabase for local testing)
- Placeholder PNG icons (solid rose + white circle)

## 7. Open decisions: brainstorm with me BEFORE building
1. **Scope/MVP.** Which tabs are daily-use? (I suspect meds + photos.) Trim or sequence the rest?
2. **Platform re-check.** If reliable med reminders matter most, Flutter with native push beats a PWA (iOS web push only works once installed to home screen). Hard to reverse later.
3. **Data ownership.** Managed Supabase vs. self-hosted. Backups and export of photos + records are required either way.
4. **AI doctor's-note ingestion.** Photo of prescription or lab result → extract meds, dosage, follow-up date → prefill medication schedule and calendar. Likely the real differentiator. Needs a human confirm step before anything is saved.
5. **Audience.** Family-only, or possibly a productized app under Meraki? Drives multi-baby support, roles, onboarding, billing, and compliance (this is children's health data; consider PH Data Privacy Act implications if productized).
6. **Growth charts.** Plain curves vs. WHO percentile overlays (needs WHO reference data).
7. **Reminders.** In-app only vs. web push vs. calendar-based alarms from the `.ics`.

## 8. How I want you to work
- Terse, execution-oriented. If I say "go" or "proceed", do it.
- Critical feedback over validation. Push back on scope creep and weak decisions.
- Do **not** over-scope: build only what I confirm. Ask before anything expensive to redo.
- Explain internals in depth when you do explain; use code blocks, minimal bullet lists.
- Don't touch the DB schema without showing me the migration first.

## 9. Run it
```bash
npm install
cp .env.example .env.local   # NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY
# Supabase SQL editor: run supabase/schema.sql
npm run dev
```
Sign up → create baby → second parent joins with the invite code shown in the header.

## 10. First task for you
Read this file, skim `supabase/schema.sql` and `app/(app)/actions.ts`, then **don't write code**. Summarize your take on section 7 and recommend an MVP cut with reasoning, then wait for my confirmation.
