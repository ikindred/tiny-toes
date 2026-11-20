-- Milk lifecycle: an append-only event trace per milk batch. The quick_logs row stays the batch (its original
-- pump data is never edited); every step is a row in milk_events, and the batch's cached status, discard_by and
-- milk_state/location columns are rewritten in the same transaction as each event. Additive only.

alter table quick_logs add column if not exists milk_status text;

alter table quick_logs drop constraint if exists quick_logs_milk_status_check;
alter table quick_logs add constraint quick_logs_milk_status_check check (
  milk_status is null
  or (kind = 'milk' and milk_status in
      ('room','fridge','freezer','thawed_fridge','thawed_room','warmed','leftover','finished','discarded'))
);

create table if not exists milk_events (
  id uuid primary key default gen_random_uuid(),
  -- seq gives a stable order to events that share the same timestamp
  seq bigint generated always as identity,
  milk_id uuid not null references quick_logs(id) on delete cascade,
  baby_id uuid not null references babies(id) on delete cascade,
  kind text not null check (kind in
    ('pumped','moved_fridge','moved_freezer','thawed_fridge','thawed_room','warmed','leftover','finished','discarded')),
  at timestamptz not null,
  recorded_by uuid default auth.uid() references auth.users(id) on delete set null,
  note text,
  voided_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists milk_events_milk_idx on milk_events (milk_id, at, seq);

-- Backfill, safe to run on an empty or a populated database and safe to re-run.
-- 1) the cached status of every existing milk row
update quick_logs set milk_status = case
    when milk_closed_reason is not null then milk_closed_reason
    when milk_state = 'fresh' then milk_location
    when milk_state = 'thawed' then 'thawed_' || milk_thaw_method
    else milk_state
  end
where kind = 'milk' and milk_status is null;

-- 2) a pumped event for every existing row, plus the steps its current state implies (same time)
insert into milk_events (milk_id, baby_id, kind, at, recorded_by)
select q.id, q.baby_id, k.kind, q.logged_at, q.created_by
from quick_logs q
cross join lateral unnest(
  case
    when q.milk_state = 'fresh' and q.milk_location = 'fridge' then array['pumped','moved_fridge']
    when q.milk_state = 'fresh' and q.milk_location = 'freezer' then array['pumped','moved_freezer']
    when q.milk_state = 'warmed' then array['pumped','warmed']
    when q.milk_state = 'leftover' then array['pumped','leftover']
    when q.milk_state = 'thawed' then array['pumped','moved_freezer','thawed_' || q.milk_thaw_method]
    else array['pumped']
  end
) with ordinality as k(kind, position)
where q.kind = 'milk' and not exists (select 1 from milk_events e where e.milk_id = q.id)
order by q.id, k.position;

-- 3) the finished or discarded step for rows that were already closed
insert into milk_events (milk_id, baby_id, kind, at, recorded_by)
select q.id, q.baby_id, q.milk_closed_reason, greatest(q.milk_closed_at, q.logged_at), q.created_by
from quick_logs q
where q.kind = 'milk' and q.milk_closed_at is not null and q.milk_closed_reason is not null
  and not exists (select 1 from milk_events e where e.milk_id = q.id and e.kind in ('finished','discarded'));

-- Row level security: members read their baby's events; nobody can write them directly, so history can only be
-- appended or have its latest step voided through the functions below.
alter table milk_events enable row level security;

drop policy if exists milk_events_select on milk_events;
create policy milk_events_select on milk_events for select using (is_member(baby_id));

revoke all on milk_events from anon, authenticated;
grant select on milk_events to authenticated;

-- Internal helper: rewrites the batch's cached columns from a jsonb object computed by the app's rules module.
create or replace function milk_write_cache(p_milk uuid, p_cache jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  update quick_logs set
    milk_status = p_cache->>'status',
    discard_by = (p_cache->>'discard_by')::timestamptz,
    milk_state = p_cache->>'state',
    milk_location = p_cache->>'location',
    milk_thaw_method = p_cache->>'thaw_method',
    milk_closed_at = (p_cache->>'closed_at')::timestamptz,
    milk_closed_reason = p_cache->>'closed_reason'
  where id = p_milk and kind = 'milk';
end $$;

-- Creates a batch and its first events in one transaction. p_events is [{"kind": "...", "at": "..."}].
create or replace function milk_create_batch(
  p_baby uuid, p_type text, p_logged_at timestamptz, p_note text, p_photo_paths text[], p_events jsonb, p_cache jsonb
) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if not is_member(p_baby) then raise exception 'milk_not_allowed'; end if;
  if p_type not in ('breast','formula') then raise exception 'milk_bad_type'; end if;
  if jsonb_typeof(p_events) <> 'array' or jsonb_array_length(p_events) = 0 then raise exception 'milk_no_events'; end if;

  insert into quick_logs (baby_id, kind, logged_at, note, photo_paths, milk_type, milk_state, milk_location,
                          milk_thaw_method, discard_by, milk_status)
  values (p_baby, 'milk', p_logged_at, p_note, coalesce(p_photo_paths, '{}'), p_type, p_cache->>'state',
          p_cache->>'location', p_cache->>'thaw_method', (p_cache->>'discard_by')::timestamptz, p_cache->>'status')
  returning id into v_id;

  insert into milk_events (milk_id, baby_id, kind, at)
  select v_id, p_baby, e->>'kind', (e->>'at')::timestamptz
  from jsonb_array_elements(p_events) with ordinality as t(e, position)
  order by t.position;

  return v_id;
end $$;

-- Appends one event and refreshes the cache atomically. p_expected_last is the id of the latest non-voided event
-- the caller saw (null for none); if someone else changed the batch meanwhile this refuses instead of overwriting.
create or replace function milk_append_event(
  p_milk uuid, p_kind text, p_at timestamptz, p_note text, p_expected_last uuid, p_cache jsonb
) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_baby uuid; v_last uuid; v_event uuid;
begin
  select baby_id into v_baby from quick_logs where id = p_milk and kind = 'milk' for update;
  if v_baby is null or not is_member(v_baby) then raise exception 'milk_not_found'; end if;

  select id into v_last from milk_events
   where milk_id = p_milk and voided_at is null order by at desc, seq desc limit 1;
  if v_last is distinct from p_expected_last then raise exception 'milk_changed'; end if;

  insert into milk_events (milk_id, baby_id, kind, at, note)
  values (p_milk, v_baby, p_kind, p_at, p_note) returning id into v_event;

  perform milk_write_cache(p_milk, p_cache);
  return v_event;
end $$;

-- Marks the latest non-voided event voided (never the first pumped event) and refreshes the cache atomically.
create or replace function milk_void_last_event(p_milk uuid, p_expected_last uuid, p_cache jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_baby uuid; v_last uuid; v_kind text;
begin
  select baby_id into v_baby from quick_logs where id = p_milk and kind = 'milk' for update;
  if v_baby is null or not is_member(v_baby) then raise exception 'milk_not_found'; end if;

  select id, kind into v_last, v_kind from milk_events
   where milk_id = p_milk and voided_at is null order by at desc, seq desc limit 1;
  if v_last is distinct from p_expected_last then raise exception 'milk_changed'; end if;
  if v_kind = 'pumped' then raise exception 'milk_cannot_undo_first'; end if;

  update milk_events set voided_at = now() where id = v_last;
  perform milk_write_cache(p_milk, p_cache);
  return v_last;
end $$;

revoke all on function milk_write_cache(uuid, jsonb) from public, anon, authenticated;
revoke all on function milk_create_batch(uuid, text, timestamptz, text, text[], jsonb, jsonb) from public, anon;
revoke all on function milk_append_event(uuid, text, timestamptz, text, uuid, jsonb) from public, anon;
revoke all on function milk_void_last_event(uuid, uuid, jsonb) from public, anon;
grant execute on function milk_create_batch(uuid, text, timestamptz, text, text[], jsonb, jsonb) to authenticated;
grant execute on function milk_append_event(uuid, text, timestamptz, text, uuid, jsonb) to authenticated;
grant execute on function milk_void_last_event(uuid, uuid, jsonb) to authenticated;
