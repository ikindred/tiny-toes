-- Sleep tracking: one row per sleep session. ended_at is null while the baby is still sleeping.
-- Additive only. Sleep sessions are simple logs (editable and deletable), unlike the milk event trace.

-- btree_gist lets an exclusion constraint combine equality on baby_id with range overlap.
create extension if not exists btree_gist;

create table sleep_sessions (
  id uuid primary key default gen_random_uuid(),
  baby_id uuid not null references babies(id) on delete cascade,
  started_at timestamptz not null,
  ended_at timestamptz,
  note text,
  recorded_by uuid default auth.uid() references auth.users(id),
  created_at timestamptz not null default now(),
  constraint sleep_sessions_end_after_start check (ended_at is null or ended_at > started_at),
  -- Sessions for the same baby never overlap. An open session is treated as running to infinity, so this
  -- also stops a second session from starting while one is open.
  constraint sleep_sessions_no_overlap exclude using gist (
    baby_id with =,
    tstzrange(started_at, coalesce(ended_at, 'infinity'::timestamptz), '[)') with &&
  )
);

-- At most one open session per baby (clearer error than the overlap constraint for "already sleeping").
create unique index sleep_sessions_one_open_idx on sleep_sessions (baby_id) where ended_at is null;
create index sleep_sessions_baby_started_idx on sleep_sessions (baby_id, started_at desc);

-- Neither time may be in the future (one minute of clock skew allowed). The app checks this too; this is the backstop.
create or replace function sleep_sessions_not_future() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.started_at > now() + interval '1 minute'
     or (new.ended_at is not null and new.ended_at > now() + interval '1 minute') then
    raise exception 'sleep_in_future';
  end if;
  return new;
end $$;

create trigger sleep_sessions_not_future before insert or update of started_at, ended_at on sleep_sessions
  for each row execute function sleep_sessions_not_future();

-- Same family-scoped pattern as quick_logs: only members of the baby can read or change its sleep.
alter table sleep_sessions enable row level security;
create policy sleep_sessions_all on sleep_sessions for all
  using (is_member(baby_id)) with check (is_member(baby_id));
