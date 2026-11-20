-- Milk step times, enforced in the database as well as the app. For every NEW write:
--   * a step can't be earlier than the step before it (equal is fine; compared to the minute, because the pickers have no seconds)
--   * nothing can be in the future (one minute of clock skew is tolerated)
-- Typed errors the app maps to friendly messages: milk_step_before_previous, milk_step_in_future.
-- Existing rows that already break the order are not touched and still read fine: nothing here validates stored data.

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

  if p_logged_at > now() + interval '1 minute' then raise exception 'milk_step_in_future'; end if;
  if exists (
    select 1 from jsonb_array_elements(p_events) as x(e) where (e->>'at')::timestamptz > now() + interval '1 minute'
  ) then raise exception 'milk_step_in_future'; end if;
  if exists (
    select 1 from (
      select (e->>'at')::timestamptz as t,
             lag((e->>'at')::timestamptz) over (order by position) as prev_t
      from jsonb_array_elements(p_events) with ordinality as x(e, position)
    ) s
    where prev_t is not null and date_trunc('minute', t) < date_trunc('minute', prev_t)
  ) then raise exception 'milk_step_before_previous'; end if;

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
declare v_baby uuid; v_last uuid; v_last_at timestamptz; v_event uuid;
begin
  select baby_id into v_baby from quick_logs where id = p_milk and kind = 'milk' for update;
  if v_baby is null or not is_member(v_baby) then raise exception 'milk_not_found'; end if;

  select id, at into v_last, v_last_at from milk_events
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

-- Saves the feed's time, links the milk and appends the outcome event, all in one transaction.
-- The outcome is at the feed's time, so the same rules apply to it: not before the batch's last step, not in the future.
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
    select id, at into v_last, v_last_at from milk_events where milk_id = v_batch and voided_at is null order by at desc, seq desc limit 1;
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
