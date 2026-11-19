-- Invite a parent by email. Additive only (no drops).
-- The raw invite token is never stored: only its SHA-256 hex. The existing join_baby invite-code RPC is untouched.

-- Relationship label shown on the Family page ("Mother", "Father", ...). Null for members who joined before this.
alter table baby_members add column if not exists relationship text;

create table invitations (
  id uuid primary key default gen_random_uuid(),
  baby_id uuid not null references babies(id) on delete cascade,
  email text not null check (email = lower(email)),
  relationship text not null check (relationship in ('Mother','Father','Guardian','Other')),
  token_hash text not null unique,
  invited_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  sent_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '7 days',
  accepted_at timestamptz,
  accepted_by uuid references auth.users(id) on delete set null,
  revoked_at timestamptz
);

-- At most one PENDING (not accepted, not revoked) invite per baby + address.
create unique index invitations_one_pending_idx on invitations (baby_id, email)
  where accepted_at is null and revoked_at is null;
create index invitations_baby_created_idx on invitations (baby_id, created_at desc);

-- Limits and housekeeping on insert: max 3 pending (unexpired) invites per baby, max 10 created per baby per 24 hours.
-- An expired-but-unrevoked invite for the same address is revoked first so it can't block re-inviting.
create or replace function invitations_before_insert() returns trigger
language plpgsql set search_path = public as $$
declare pending_count int; recent_count int;
begin
  perform pg_advisory_xact_lock(hashtext(new.baby_id::text));

  update invitations set revoked_at = now()
   where baby_id = new.baby_id and email = new.email
     and accepted_at is null and revoked_at is null and expires_at <= now();

  select count(*) into pending_count from invitations
   where baby_id = new.baby_id and accepted_at is null and revoked_at is null and expires_at > now();
  if pending_count >= 3 then raise exception 'invite_limit_pending'; end if;

  select count(*) into recent_count from invitations
   where baby_id = new.baby_id and created_at > now() - interval '24 hours';
  if recent_count >= 10 then raise exception 'invite_limit_daily'; end if;

  return new;
end $$;

create trigger invitations_guard before insert on invitations
  for each row execute function invitations_before_insert();

alter table invitations enable row level security;

create policy invitations_select on invitations for select using (is_member(baby_id));
create policy invitations_insert on invitations for insert with check (is_member(baby_id) and invited_by = auth.uid());
create policy invitations_update on invitations for update using (is_member(baby_id)) with check (is_member(baby_id));
-- No delete policy: invitations are revoked, not deleted.

-- Narrow column privileges on top of RLS: members never read token_hash and can only change what resend/revoke need.
revoke all on invitations from anon, authenticated;
grant select (id, baby_id, email, relationship, invited_by, created_at, sent_at, expires_at, accepted_at, accepted_by, revoked_at)
  on invitations to authenticated;
grant insert (baby_id, email, relationship, token_hash) on invitations to authenticated;
grant update (revoked_at, token_hash, expires_at, sent_at) on invitations to authenticated;

-- Preview for the invite page. Callable before sign-in (anon): returns nothing at all for dead or unknown links, and
-- for a live link only what the page needs. The invited email goes to whoever holds the secret link; the app masks it.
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
    'email', inv.email
  );
end $$;

-- Accept an invite as the signed-in user. The caller's confirmed email must equal the invited email.
-- Returns {ok:true, baby_id} or {ok:false, code} where code is not_authenticated | email_unconfirmed | invalid | email_mismatch.
create or replace function accept_invite(raw_token text, display_name text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  caller_email text;
  caller_confirmed boolean;
  inv invitations%rowtype;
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

  insert into baby_members (baby_id, user_id, display_name, relationship)
  values (inv.baby_id, uid, coalesce(nullif(trim(coalesce(display_name, '')), ''), 'Parent'), inv.relationship)
  on conflict (baby_id, user_id) do nothing;

  update invitations set accepted_at = now(), accepted_by = uid where id = inv.id;

  return jsonb_build_object('ok', true, 'baby_id', inv.baby_id);
end $$;

-- Lets a member reject inviting someone who is already in this baby's family, without exposing who has an account.
create or replace function email_is_member(p_baby uuid, p_email text) returns boolean
language sql security definer set search_path = public stable as $$
  select is_member(p_baby) and exists (
    select 1 from baby_members m join auth.users u on u.id = m.user_id
     where m.baby_id = p_baby and lower(u.email) = lower(p_email)
  );
$$;

revoke all on function get_invite_preview(text), accept_invite(text, text), email_is_member(uuid, text) from public;
grant execute on function get_invite_preview(text) to anon, authenticated;
grant execute on function accept_invite(text, text) to authenticated;
grant execute on function email_is_member(uuid, text) to authenticated;
