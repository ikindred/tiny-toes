-- Baby Diary schema. Run in Supabase SQL editor (once).
create extension if not exists "pgcrypto";

create table babies (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  birth_date date not null,
  invite_code text not null unique default substr(replace(gen_random_uuid()::text,'-',''),1,8),
  created_by uuid not null default auth.uid() references auth.users(id),
  created_at timestamptz not null default now()
);

create table baby_members (
  baby_id uuid not null references babies(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  display_name text,
  created_at timestamptz not null default now(),
  primary key (baby_id, user_id)
);

create table entries (
  id uuid primary key default gen_random_uuid(),
  baby_id uuid not null references babies(id) on delete cascade,
  kind text not null check (kind in ('moment','milestone','concern')),
  title text not null,
  body text,
  entry_date date not null default current_date,
  photo_paths text[] not null default '{}',
  resolved boolean not null default false,
  created_by uuid not null default auth.uid() references auth.users(id),
  created_at timestamptz not null default now()
);

create table measurements (
  id uuid primary key default gen_random_uuid(),
  baby_id uuid not null references babies(id) on delete cascade,
  measured_on date not null default current_date,
  weight_kg numeric(5,2),
  height_cm numeric(5,1),
  head_cm numeric(5,1),
  note text,
  created_at timestamptz not null default now()
);

create table doctor_notes (
  id uuid primary key default gen_random_uuid(),
  baby_id uuid not null references babies(id) on delete cascade,
  visit_date date not null default current_date,
  doctor text,
  clinic text,
  summary text not null,
  instructions text,
  file_paths text[] not null default '{}',
  created_at timestamptz not null default now()
);

create table medications (
  id uuid primary key default gen_random_uuid(),
  baby_id uuid not null references babies(id) on delete cascade,
  name text not null,
  dose text,
  times text[] not null default '{}',          -- ['08:00','20:00'] local time
  start_date date not null default current_date,
  end_date date,
  notes text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table med_logs (
  id uuid primary key default gen_random_uuid(),
  medication_id uuid not null references medications(id) on delete cascade,
  baby_id uuid not null references babies(id) on delete cascade,
  scheduled_for date not null,
  scheduled_time text not null,
  given_at timestamptz not null default now(),
  given_by uuid default auth.uid() references auth.users(id),
  unique (medication_id, scheduled_for, scheduled_time)
);

create table appointments (
  id uuid primary key default gen_random_uuid(),
  baby_id uuid not null references babies(id) on delete cascade,
  title text not null,
  starts_at timestamptz not null,
  location text,
  notes text,
  created_at timestamptz not null default now()
);

-- membership helper (security definer avoids RLS recursion)
create or replace function is_member(b uuid) returns boolean
language sql security definer set search_path = public stable as $$
  select exists (select 1 from baby_members where baby_id = b and user_id = auth.uid());
$$;

alter table babies enable row level security;
alter table baby_members enable row level security;
alter table entries enable row level security;
alter table measurements enable row level security;
alter table doctor_notes enable row level security;
alter table medications enable row level security;
alter table med_logs enable row level security;
alter table appointments enable row level security;

create policy babies_select on babies for select using (is_member(id) or created_by = auth.uid());
create policy babies_insert on babies for insert with check (created_by = auth.uid());
create policy babies_update on babies for update using (is_member(id));
create policy babies_delete on babies for delete using (created_by = auth.uid());

create policy members_select on baby_members for select using (user_id = auth.uid() or is_member(baby_id));
create policy members_delete on baby_members for delete using (user_id = auth.uid());
-- inserts only via RPCs below

do $$
declare t text;
begin
  foreach t in array array['entries','measurements','doctor_notes','medications','med_logs','appointments'] loop
    execute format('create policy %I_all on %I for all using (is_member(baby_id)) with check (is_member(baby_id))', t, t);
  end loop;
end $$;

-- create baby + add creator as member atomically
create or replace function create_baby(p_name text, p_birth date, p_display text)
returns uuid language plpgsql security definer set search_path = public as $$
declare b uuid;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  insert into babies(name, birth_date, created_by) values (p_name, p_birth, auth.uid()) returning id into b;
  insert into baby_members(baby_id, user_id, display_name) values (b, auth.uid(), p_display);
  return b;
end $$;

-- join with invite code (second parent)
create or replace function join_baby(p_code text, p_display text)
returns uuid language plpgsql security definer set search_path = public as $$
declare b uuid;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  select id into b from babies where invite_code = lower(trim(p_code));
  if b is null then raise exception 'invalid invite code'; end if;
  insert into baby_members(baby_id, user_id, display_name) values (b, auth.uid(), p_display)
    on conflict do nothing;
  return b;
end $$;

-- private storage bucket; object path convention: <baby_id>/<uuid>.<ext>
insert into storage.buckets (id, name, public) values ('baby-media','baby-media', false)
  on conflict do nothing;

create policy media_select on storage.objects for select
  using (bucket_id = 'baby-media' and is_member(((storage.foldername(name))[1])::uuid));
create policy media_insert on storage.objects for insert
  with check (bucket_id = 'baby-media' and is_member(((storage.foldername(name))[1])::uuid));
create policy media_delete on storage.objects for delete
  using (bucket_id = 'baby-media' and is_member(((storage.foldername(name))[1])::uuid));
