-- Editing milk without rewriting history. Past milk_events rows are never changed. A correction is appended to
-- milk_corrections (which field, its old and new value, who made it and when), and the current state is the original
-- events with the corrections laid over them. milk_apply_edit() writes the corrections and refreshes the cached columns
-- on quick_logs in one transaction, so Today, the Quick log rows, Milk watch, notifications and analytics all agree.

-- ---- Amount of a batch (optional) ----

alter table quick_logs add column if not exists milk_amount numeric(6,1);
alter table quick_logs add column if not exists milk_unit text;

alter table quick_logs drop constraint if exists quick_logs_milk_amount_check;
alter table quick_logs add constraint quick_logs_milk_amount_check check (
  (milk_amount is null and milk_unit is null)
  or (milk_unit = 'ml' and milk_amount between 1 and 1000)
  or (milk_unit = 'oz' and milk_amount between 0.1 and 35)
);

-- ---- The corrections log: append only ----

create table if not exists milk_corrections (
  id uuid primary key default gen_random_uuid(),
  -- seq gives corrections a stable order
  seq bigint generated always as identity,
  milk_id uuid not null references quick_logs(id) on delete cascade,
  baby_id uuid not null references babies(id) on delete cascade,
  -- the event whose time was corrected, or null for the batch's details (type, amount, unit, note)
  target_event_id uuid references milk_events(id) on delete cascade,
  -- {"field": {"old": ..., "new": ...}}
  changes jsonb not null,
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists milk_corrections_milk_idx on milk_corrections (milk_id, seq);

alter table milk_corrections enable row level security;
drop policy if exists milk_corrections_select on milk_corrections;
create policy milk_corrections_select on milk_corrections for select using (is_member(baby_id));
-- Members can read the log; nobody writes it directly. Only milk_apply_edit() below appends to it.
revoke all on milk_corrections from anon, authenticated;
grant select on milk_corrections to authenticated;

-- ---- Events with their corrected times (what the functions below validate against) ----

create or replace view milk_events_effective with (security_invoker = true) as
select e.id, e.milk_id, e.baby_id, e.kind, e.seq, e.note, e.voided_at, e.recorded_by,
  coalesce(
    (select (c.changes->'at'->>'new')::timestamptz from milk_corrections c
      where c.target_event_id = e.id and c.changes ? 'at' order by c.seq desc limit 1),
    e.at) as at
from milk_events e;
grant select on milk_events_effective to authenticated;

-- ---- The functions that read the latest step now use the corrected times ----

create or replace function milk_append_event(
  p_milk uuid, p_kind text, p_at timestamptz, p_note text, p_expected_last uuid, p_cache jsonb
) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_baby uuid; v_last uuid; v_last_at timestamptz; v_event uuid;
begin
  select baby_id into v_baby from quick_logs where id = p_milk and kind = 'milk' for update;
  if v_baby is null or not is_member(v_baby) then raise exception 'milk_not_found'; end if;

  select id, at into v_last, v_last_at from milk_events_effective
   where milk_id = p_milk and voided_at is null order by at desc, seq desc limit 1;
  if v_last is distinct from p_expected_last then raise exception 'milk_changed'; end if;

  if p_at > now() + interval '1 minute' then raise exception 'milk_step_in_future'; end if;
  if v_last_at is not null and date_trunc('minute', p_at) < date_trunc('minute', v_last_at) then
    raise exception 'milk_step_before_previous';
  end if;

  insert into milk_events (milk_id, baby_id, kind, at, note)
  values (p_milk, v_baby, p_kind, p_at, p_note) returning id into v_event;

  perform milk_write_cache(p_milk, p_cache);
  return v_event;
end $$;

create or replace function milk_void_last_event(p_milk uuid, p_expected_last uuid, p_cache jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_baby uuid; v_last uuid; v_kind text;
begin
  select baby_id into v_baby from quick_logs where id = p_milk and kind = 'milk' for update;
  if v_baby is null or not is_member(v_baby) then raise exception 'milk_not_found'; end if;

  select id, kind into v_last, v_kind from milk_events_effective
   where milk_id = p_milk and voided_at is null order by at desc, seq desc limit 1;
  if v_last is distinct from p_expected_last then raise exception 'milk_changed'; end if;
  if v_kind = 'pumped' then raise exception 'milk_cannot_undo_first'; end if;

  update milk_events set voided_at = now() where id = v_last;
  perform milk_write_cache(p_milk, p_cache);
  return v_last;
end $$;

create or replace function feed_apply_milk(
  p_feed uuid, p_feed_at timestamptz, p_batch uuid, p_new jsonb, p_outcome text,
  p_expected_last uuid, p_cache jsonb, p_summary text
) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_baby uuid; v_linked uuid; v_batch uuid; v_batch_baby uuid; v_last uuid; v_last_at timestamptz; v_event uuid;
begin
  select baby_id, milk_batch_id into v_baby, v_linked from quick_logs where id = p_feed and kind = 'feed' for update;
  if v_baby is null or not is_member(v_baby) then raise exception 'feed_not_found'; end if;
  if v_linked is not null then raise exception 'feed_already_linked'; end if;
  if p_outcome not in ('finished','leftover') then raise exception 'feed_bad_outcome'; end if;
  if p_feed_at > now() + interval '1 minute' then raise exception 'milk_step_in_future'; end if;

  if p_new is not null then
    if exists (
      select 1 from jsonb_array_elements(p_new->'events') as x(e) where (e->>'at')::timestamptz > now() + interval '1 minute'
    ) then raise exception 'milk_step_in_future'; end if;
    select max((e->>'at')::timestamptz) into v_last_at from jsonb_array_elements(p_new->'events') as x(e);
    if v_last_at is not null and date_trunc('minute', p_feed_at) < date_trunc('minute', v_last_at) then
      raise exception 'milk_step_before_previous';
    end if;

    insert into quick_logs (baby_id, kind, logged_at, milk_type, milk_state, milk_location, discard_by, milk_status)
    values (v_baby, 'milk', (p_new->>'logged_at')::timestamptz, p_new->>'type', 'fresh', 'room', now(), 'room')
    returning id into v_batch;
    insert into milk_events (milk_id, baby_id, kind, at)
    select v_batch, v_baby, e->>'kind', (e->>'at')::timestamptz
    from jsonb_array_elements(p_new->'events') with ordinality as t(e, position) order by t.position;
  else
    select baby_id into v_batch_baby from quick_logs where id = p_batch and kind = 'milk' for update;
    if v_batch_baby is null or v_batch_baby <> v_baby then raise exception 'milk_not_found'; end if;
    v_batch := p_batch;
    select id, at into v_last, v_last_at from milk_events_effective where milk_id = v_batch and voided_at is null order by at desc, seq desc limit 1;
    if v_last is distinct from p_expected_last then raise exception 'milk_changed'; end if;
    if v_last_at is not null and date_trunc('minute', p_feed_at) < date_trunc('minute', v_last_at) then
      raise exception 'milk_step_before_previous';
    end if;
  end if;

  insert into milk_events (milk_id, baby_id, kind, at, note)
  values (v_batch, v_baby, p_outcome, p_feed_at, 'feed') returning id into v_event;
  perform milk_write_cache(v_batch, p_cache);
  update quick_logs set logged_at = p_feed_at, milk_batch_id = v_batch, milk_event_id = v_event, milk_link_summary = p_summary
   where id = p_feed;
  return v_event;
end $$;

create or replace function feed_unlink_milk(p_feed uuid, p_cache jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_baby uuid; v_batch uuid; v_event uuid; v_last uuid;
begin
  select baby_id, milk_batch_id, milk_event_id into v_baby, v_batch, v_event
    from quick_logs where id = p_feed and kind = 'feed' for update;
  if v_baby is null or not is_member(v_baby) then raise exception 'feed_not_found'; end if;
  if v_event is null then return null; end if;

  select id into v_last from milk_events_effective where milk_id = v_batch and voided_at is null order by at desc, seq desc limit 1;
  if v_last is distinct from v_event then raise exception 'milk_has_later_events'; end if;

  update milk_events set voided_at = now() where id = v_event;
  perform milk_write_cache(v_batch, p_cache);
  update quick_logs set milk_batch_id = null, milk_event_id = null, milk_link_summary = null where id = p_feed;
  return v_event;
end $$;

-- ---- The edit itself ----
-- p_details: the batch's new display values {"type","amount","unit","note","logged_at"} (all of them, null where empty).
-- p_changes: the detail corrections to record {"field": {"old": ..., "new": ...}} (may be empty).
-- p_shifts:  step time corrections [{"event_id": "...", "old_at": "...", "new_at": "..."}] (may be empty).
-- p_cache:   the recomputed status, use-by and storage columns (same shape milk_write_cache takes).
-- p_expected_corrections: how many corrections the caller saw; if someone else edited meanwhile this refuses.
-- Re-validates the order with the corrections applied: a step can't be before the one before it, and no new time
-- can be in the future. Returns the new number of corrections.
create or replace function milk_apply_edit(
  p_milk uuid, p_expected_corrections int, p_details jsonb, p_changes jsonb, p_shifts jsonb, p_cache jsonb
) returns int
language plpgsql security definer set search_path = public as $$
declare
  v_baby uuid; v_count int; v_prev timestamptz; v_row record; v_shift record; v_type text;
begin
  select baby_id into v_baby from quick_logs where id = p_milk and kind = 'milk' for update;
  if v_baby is null or not is_member(v_baby) then raise exception 'milk_not_found'; end if;

  select count(*) into v_count from milk_corrections where milk_id = p_milk;
  if v_count <> p_expected_corrections then raise exception 'milk_changed'; end if;

  v_type := p_details->>'type';
  if v_type not in ('breast','formula') then raise exception 'milk_bad_type'; end if;

  -- No new time may be in the future.
  for v_shift in select (s->>'new_at')::timestamptz as new_at from jsonb_array_elements(coalesce(p_shifts, '[]'::jsonb)) as x(s) loop
    if v_shift.new_at > now() + interval '1 minute' then raise exception 'milk_step_in_future'; end if;
  end loop;

  -- The steps, in their original order, with the new times applied, must still be in time order.
  v_prev := null;
  for v_row in
    select e.id, coalesce(o.new_at, e.at) as at
    from milk_events_effective e
    left join jsonb_to_recordset(coalesce(p_shifts, '[]'::jsonb)) as o(event_id uuid, new_at timestamptz) on o.event_id = e.id
    where e.milk_id = p_milk and e.voided_at is null
    order by e.seq
  loop
    if v_prev is not null and date_trunc('minute', v_row.at) < date_trunc('minute', v_prev) then
      raise exception 'milk_step_before_previous';
    end if;
    v_prev := v_row.at;
  end loop;

  -- Append the corrections (never an update or delete of an earlier row).
  if p_changes is not null and p_changes <> '{}'::jsonb then
    insert into milk_corrections (milk_id, baby_id, target_event_id, changes) values (p_milk, v_baby, null, p_changes);
  end if;
  for v_shift in
    select (s->>'event_id')::uuid as event_id, s->>'old_at' as old_at, s->>'new_at' as new_at
    from jsonb_array_elements(coalesce(p_shifts, '[]'::jsonb)) as x(s)
  loop
    insert into milk_corrections (milk_id, baby_id, target_event_id, changes)
    values (p_milk, v_baby, v_shift.event_id, jsonb_build_object('at', jsonb_build_object('old', v_shift.old_at, 'new', v_shift.new_at)));
  end loop;

  -- Refresh what the app reads, in the same transaction.
  update quick_logs set
    milk_type = v_type,
    milk_amount = nullif(p_details->>'amount', '')::numeric,
    milk_unit = nullif(p_details->>'unit', ''),
    note = nullif(p_details->>'note', ''),
    logged_at = coalesce((p_details->>'logged_at')::timestamptz, logged_at)
  where id = p_milk;
  perform milk_write_cache(p_milk, p_cache);

  -- Feed notes linked to this batch show its type in their chip ("Breast milk, leftover").
  update quick_logs f set milk_link_summary =
    (case v_type when 'breast' then 'Breast milk' else 'Formula' end) || ', ' ||
    coalesce((select case e.kind when 'leftover' then 'leftover' else 'finished' end from milk_events e where e.id = f.milk_event_id), 'finished')
  where f.milk_batch_id = p_milk and f.milk_event_id is not null;

  select count(*) into v_count from milk_corrections where milk_id = p_milk;
  return v_count;
end $$;

revoke all on function milk_apply_edit(uuid, int, jsonb, jsonb, jsonb, jsonb) from public, anon;
grant execute on function milk_apply_edit(uuid, int, jsonb, jsonb, jsonb, jsonb) to authenticated;
