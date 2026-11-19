-- Email notifications: per-user preferences and a send log. Additive only (no drops).
-- The cron route reads both with the service role; members edit only their own preferences.

create table notification_prefs (
  user_id uuid not null references auth.users(id) on delete cascade,
  baby_id uuid not null references babies(id) on delete cascade,
  email_enabled boolean not null default true,            -- master switch
  appointment_reminders boolean not null default true,
  medication_reminders boolean not null default true,
  missed_med_alerts boolean not null default true,
  -- minutes before an appointment: default 1 day and 1 hour before
  appointment_lead_minutes int[] not null default '{1440,60}'
    check (cardinality(appointment_lead_minutes) <= 4
           and 0 < all(appointment_lead_minutes) and 20160 >= all(appointment_lead_minutes)),
  missed_med_delay_minutes int not null default 30 check (missed_med_delay_minutes between 5 and 240),
  updated_at timestamptz not null default now(),
  primary key (user_id, baby_id)
);

create or replace function notification_prefs_touch() returns trigger
language plpgsql set search_path = public as $$
begin
  new.updated_at = now();
  return new;
end $$;

create trigger notification_prefs_touch before update on notification_prefs
  for each row execute function notification_prefs_touch();

alter table notification_prefs enable row level security;
create policy notification_prefs_own on notification_prefs for all
  using (user_id = auth.uid() and is_member(baby_id))
  with check (user_id = auth.uid() and is_member(baby_id));

-- One row per (recipient, kind, item, scheduled time): the unique key is what stops a reminder sending twice.
create table notification_log (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null,
  ref_id uuid not null,
  scheduled_for timestamptz not null,
  sent_at timestamptz,
  status text not null default 'claimed' check (status in ('claimed','sent','failed')),
  error text,
  created_at timestamptz not null default now(),
  unique (user_id, kind, ref_id, scheduled_for)
);

create index notification_log_scheduled_idx on notification_log (scheduled_for);

-- No client access at all: only the service role (which bypasses RLS) reads or writes the log.
alter table notification_log enable row level security;
revoke all on notification_log from anon, authenticated;

/*
-- SCHEDULING (run once in the Supabase SQL editor AFTER the app is deployed; not part of this migration).
-- Vercel Hobby cron runs once a day, so Supabase pg_cron + pg_net calls the route every 5 minutes instead.
-- Replace <APP_URL> and <CRON_SECRET>. Prefer storing the secret in Supabase Vault over pasting it here.

create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.schedule(
  'tiny-toes-notify',
  '*/5 * * * *',
  $$
  select net.http_get(
    url := '<APP_URL>/api/cron/notify',
    headers := jsonb_build_object('Authorization', 'Bearer <CRON_SECRET>')
  );
  $$
);

-- Diagnostics
select * from cron.job;                                                     -- is the job registered?
select * from cron.job_run_details order by start_time desc limit 20;       -- did each run fire?
select * from net._http_response order by created desc limit 20;            -- what did the route answer?

-- To stop it:  select cron.unschedule('tiny-toes-notify');
*/
