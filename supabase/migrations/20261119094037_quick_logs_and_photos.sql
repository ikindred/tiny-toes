-- Quick Log (pee / poop / feed) plus photos on medications and measurements.
-- Additive only. The baby-media storage policies (select/insert/delete) already exist from init.

create table quick_logs (
  id uuid primary key default gen_random_uuid(),
  baby_id uuid not null references babies(id) on delete cascade,
  kind text not null check (kind in ('pee','poop','feed')),
  logged_at timestamptz not null default now(),
  note text,
  photo_paths text[] not null default '{}',
  created_by uuid default auth.uid() references auth.users(id),
  created_at timestamptz not null default now()
);

create index quick_logs_baby_logged_idx on quick_logs (baby_id, logged_at desc);

alter table quick_logs enable row level security;

create policy quick_logs_all on quick_logs for all
  using (is_member(baby_id)) with check (is_member(baby_id));

alter table medications add column if not exists photo_paths text[] not null default '{}';
alter table measurements add column if not exists photo_paths text[] not null default '{}';
