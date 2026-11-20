-- Optional milk on a feed note. A feed can point at the milk batch it used and at the milk event it created.
-- Additive only; existing feeds are unaffected (all new columns are null).

alter table quick_logs add column if not exists milk_batch_id uuid references quick_logs(id) on delete set null;
alter table quick_logs add column if not exists milk_event_id uuid references milk_events(id) on delete set null;
-- Short text for the feed row chip, e.g. "Breast milk, leftover".
alter table quick_logs add column if not exists milk_link_summary text;

alter table quick_logs drop constraint if exists quick_logs_feed_milk_link_check;
alter table quick_logs add constraint quick_logs_feed_milk_link_check
  check (milk_batch_id is null or kind = 'feed');

-- Saves the feed's time, links the milk and appends the outcome event, all in one transaction.
-- Either p_batch (an existing batch) or p_new (a new batch: {"type","logged_at","events":[{"kind","at"}]}) is given.
-- p_cache is the batch's cached columns after the outcome, computed by the app's rules module.
create or replace function feed_apply_milk(
  p_feed uuid, p_feed_at timestamptz, p_batch uuid, p_new jsonb, p_outcome text,
  p_expected_last uuid, p_cache jsonb, p_summary text
) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_baby uuid; v_linked uuid; v_batch uuid; v_batch_baby uuid; v_last uuid; v_event uuid;
begin
  select baby_id, milk_batch_id into v_baby, v_linked from quick_logs where id = p_feed and kind = 'feed' for update;
  if v_baby is null or not is_member(v_baby) then raise exception 'feed_not_found'; end if;
  if v_linked is not null then raise exception 'feed_already_linked'; end if;
  if p_outcome not in ('finished','leftover') then raise exception 'feed_bad_outcome'; end if;

  if p_new is not null then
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
    select id into v_last from milk_events where milk_id = v_batch and voided_at is null order by at desc, seq desc limit 1;
    if v_last is distinct from p_expected_last then raise exception 'milk_changed'; end if;
  end if;

  insert into milk_events (milk_id, baby_id, kind, at, note)
  values (v_batch, v_baby, p_outcome, p_feed_at, 'feed') returning id into v_event;
  perform milk_write_cache(v_batch, p_cache);
  update quick_logs set logged_at = p_feed_at, milk_batch_id = v_batch, milk_event_id = v_event, milk_link_summary = p_summary
   where id = p_feed;
  return v_event;
end $$;

-- Removes the link: voids the linked milk event only if it is still the batch's last one, then clears the feed's link.
-- p_cache is the batch's cached columns without that event.
create or replace function feed_unlink_milk(p_feed uuid, p_cache jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_baby uuid; v_batch uuid; v_event uuid; v_last uuid;
begin
  select baby_id, milk_batch_id, milk_event_id into v_baby, v_batch, v_event
    from quick_logs where id = p_feed and kind = 'feed' for update;
  if v_baby is null or not is_member(v_baby) then raise exception 'feed_not_found'; end if;
  if v_event is null then return null; end if;

  select id into v_last from milk_events where milk_id = v_batch and voided_at is null order by at desc, seq desc limit 1;
  if v_last is distinct from v_event then raise exception 'milk_has_later_events'; end if;

  update milk_events set voided_at = now() where id = v_event;
  perform milk_write_cache(v_batch, p_cache);
  update quick_logs set milk_batch_id = null, milk_event_id = null, milk_link_summary = null where id = p_feed;
  return v_event;
end $$;

revoke all on function feed_apply_milk(uuid, timestamptz, uuid, jsonb, text, uuid, jsonb, text) from public, anon;
revoke all on function feed_unlink_milk(uuid, jsonb) from public, anon;
grant execute on function feed_apply_milk(uuid, timestamptz, uuid, jsonb, text, uuid, jsonb, text) to authenticated;
grant execute on function feed_unlink_milk(uuid, jsonb) to authenticated;
