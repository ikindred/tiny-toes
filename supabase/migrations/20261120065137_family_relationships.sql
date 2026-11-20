-- Family: validated relationship (with a label for "Other"), editing members, and removing members.
-- Existing rows keep their current value (the only values stored so far are NULL and 'Mother', both allowed).

-- ---- Relationship values ----

alter table baby_members add column if not exists relationship_label text;

alter table baby_members drop constraint if exists baby_members_relationship_check;
alter table baby_members add constraint baby_members_relationship_check
  check (relationship is null or relationship in ('Mother','Father','Parent','Guardian','Other'));

-- The label only exists for 'Other', and is a short text.
alter table baby_members drop constraint if exists baby_members_relationship_label_check;
alter table baby_members add constraint baby_members_relationship_label_check
  check (relationship_label is null or (relationship = 'Other' and char_length(btrim(relationship_label)) between 1 and 40));

-- Invitations carry the same choices (Parent is new) and an optional label for 'Other'.
alter table invitations add column if not exists relationship_label text;
alter table invitations drop constraint if exists invitations_relationship_check;
alter table invitations add constraint invitations_relationship_check
  check (relationship in ('Mother','Father','Parent','Guardian','Other'));
alter table invitations drop constraint if exists invitations_relationship_label_check;
alter table invitations add constraint invitations_relationship_label_check
  check (relationship_label is null or (relationship = 'Other' and char_length(btrim(relationship_label)) between 1 and 40));
grant select (relationship_label) on invitations to authenticated;
grant insert (relationship_label) on invitations to authenticated;

-- ---- Who may change what ----

-- The baby's creator is the owner.
create or replace function is_owner(b uuid) returns boolean
language sql security definer set search_path = public stable as $$
  select exists (select 1 from babies where id = b and created_by = auth.uid());
$$;
revoke all on function is_owner(uuid) from public, anon;
grant execute on function is_owner(uuid) to authenticated;

-- Any member edits their own name and relationship; the owner edits anyone's. Only those three columns can change.
drop policy if exists members_update on baby_members;
create policy members_update on baby_members for update
  using (user_id = auth.uid() or is_owner(baby_id))
  with check (user_id = auth.uid() or is_owner(baby_id));
revoke update on baby_members from anon, authenticated;
grant update (display_name, relationship, relationship_label) on baby_members to authenticated;

-- Removing a member goes only through remove_member() below, never a direct delete.
drop policy if exists members_delete on baby_members;
revoke delete on baby_members from anon, authenticated;

-- A snapshot of who was removed, so anything they recorded can still be shown with their name.
create table if not exists former_members (
  id uuid primary key default gen_random_uuid(),
  baby_id uuid not null references babies(id) on delete cascade,
  user_id uuid not null,
  display_name text,
  relationship text,
  relationship_label text,
  removed_at timestamptz not null default now(),
  removed_by uuid
);
alter table former_members enable row level security;
drop policy if exists former_members_select on former_members;
create policy former_members_select on former_members for select using (is_member(baby_id));
revoke all on former_members from anon, authenticated;
grant select on former_members to authenticated;

-- Rules: the owner removes other members; nobody removes the owner; the last member can't be removed.
-- A non-owner may remove themselves (leave). Error codes: not_authenticated, not_found, not_allowed, is_owner,
-- not_owner, last_member.
create or replace function remove_member(p_baby uuid, p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_owner uuid; v_count int; m baby_members%rowtype;
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  -- Locking the baby row makes two removals at once take turns, so the "last member" check can't be raced.
  select created_by into v_owner from babies where id = p_baby for update;
  if v_owner is null then raise exception 'not_found'; end if;
  if not is_member(p_baby) then raise exception 'not_allowed'; end if;
  select * into m from baby_members where baby_id = p_baby and user_id = p_user;
  if not found then raise exception 'not_found'; end if;
  if p_user = v_owner then raise exception 'is_owner'; end if;
  if auth.uid() <> v_owner and auth.uid() <> p_user then raise exception 'not_owner'; end if;
  select count(*) into v_count from baby_members where baby_id = p_baby;
  if v_count <= 1 then raise exception 'last_member'; end if;

  insert into former_members (baby_id, user_id, display_name, relationship, relationship_label, removed_by)
  values (p_baby, p_user, m.display_name, m.relationship, m.relationship_label, auth.uid());
  delete from baby_members where baby_id = p_baby and user_id = p_user;
end $$;
revoke all on function remove_member(uuid, uuid) from public, anon;
grant execute on function remove_member(uuid, uuid) to authenticated;

-- ---- Creating and joining with a relationship ----

drop function if exists create_baby(text, date, text);
create or replace function create_baby(
  p_name text, p_birth date, p_display text, p_relationship text default 'Parent', p_label text default null
) returns uuid language plpgsql security definer set search_path = public as $$
declare b uuid;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  insert into babies(name, birth_date, created_by) values (p_name, p_birth, auth.uid()) returning id into b;
  insert into baby_members(baby_id, user_id, display_name, relationship, relationship_label)
  values (b, auth.uid(), p_display, coalesce(p_relationship, 'Parent'), nullif(btrim(coalesce(p_label, '')), ''));
  return b;
end $$;
revoke all on function create_baby(text, date, text, text, text) from public, anon;
grant execute on function create_baby(text, date, text, text, text) to authenticated;

drop function if exists join_baby(text, text);
create or replace function join_baby(
  p_code text, p_display text, p_relationship text default 'Parent', p_label text default null
) returns uuid language plpgsql security definer set search_path = public as $$
declare b uuid;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  select id into b from babies where invite_code = lower(trim(p_code));
  if b is null then raise exception 'invalid invite code'; end if;
  insert into baby_members(baby_id, user_id, display_name, relationship, relationship_label)
  values (b, auth.uid(), p_display, coalesce(p_relationship, 'Parent'), nullif(btrim(coalesce(p_label, '')), ''))
  on conflict do nothing;
  return b;
end $$;
revoke all on function join_baby(text, text, text, text) from public, anon;
grant execute on function join_baby(text, text, text, text) to authenticated;

-- The invite preview also returns the label.
create or replace function get_invite_preview(raw_token text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  inv invitations%rowtype;
  is_already_member boolean := false;
  baby_name text;
  inviter_name text;
begin
  select * into inv from invitations
   where token_hash = encode(sha256(convert_to(coalesce(raw_token, ''), 'UTF8')), 'hex');
  if not found then
    return jsonb_build_object('status', 'invalid', 'already_member', false);
  end if;

  if auth.uid() is not null then
    is_already_member := exists (select 1 from baby_members where baby_id = inv.baby_id and user_id = auth.uid());
  end if;

  if inv.accepted_at is not null or inv.revoked_at is not null or inv.expires_at <= now() then
    return jsonb_build_object('status', 'invalid', 'already_member', is_already_member);
  end if;

  select b.name into baby_name from babies b where b.id = inv.baby_id;
  select nullif(m.display_name, '') into inviter_name from baby_members m
   where m.baby_id = inv.baby_id and m.user_id = inv.invited_by;

  return jsonb_build_object(
    'status', 'pending',
    'already_member', is_already_member,
    'baby_name', baby_name,
    'inviter_name', coalesce(inviter_name, 'A parent'),
    'relationship', inv.relationship,
    'relationship_label', inv.relationship_label,
    'email', inv.email
  );
end $$;

-- Accepting an invite: the invitee confirms their own relationship (and label); without one the invite's is used.
drop function if exists accept_invite(text, text);
create or replace function accept_invite(
  raw_token text, display_name text, p_relationship text default null, p_label text default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  caller_email text;
  caller_confirmed boolean;
  inv invitations%rowtype;
  v_relationship text;
  v_label text;
begin
  if uid is null then
    return jsonb_build_object('ok', false, 'code', 'not_authenticated');
  end if;

  select lower(u.email), u.email_confirmed_at is not null into caller_email, caller_confirmed
    from auth.users u where u.id = uid;
  if caller_email is null or not caller_confirmed then
    return jsonb_build_object('ok', false, 'code', 'email_unconfirmed');
  end if;

  select * into inv from invitations
   where token_hash = encode(sha256(convert_to(coalesce(raw_token, ''), 'UTF8')), 'hex')
   for update;
  if not found or inv.accepted_at is not null or inv.revoked_at is not null or inv.expires_at <= now() then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;

  if inv.email <> caller_email then
    return jsonb_build_object('ok', false, 'code', 'email_mismatch');
  end if;

  if p_relationship is not null then
    v_relationship := p_relationship;
    v_label := nullif(btrim(coalesce(p_label, '')), '');
  else
    v_relationship := inv.relationship;
    v_label := inv.relationship_label;
  end if;

  insert into baby_members (baby_id, user_id, display_name, relationship, relationship_label)
  values (inv.baby_id, uid, coalesce(nullif(trim(coalesce(accept_invite.display_name, '')), ''), 'Parent'), v_relationship, v_label)
  on conflict (baby_id, user_id) do nothing;

  update invitations set accepted_at = now(), accepted_by = uid where id = inv.id;

  return jsonb_build_object('ok', true, 'baby_id', inv.baby_id);
end $$;
revoke all on function accept_invite(text, text, text, text) from public;
grant execute on function accept_invite(text, text, text, text) to authenticated;
