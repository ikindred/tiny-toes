-- Milk notes on quick_logs: when milk was pumped/prepared/warmed/left over, and when to discard it.
-- Additive: replaces the kind CHECK (to allow 'milk') and adds nullable milk columns.
-- Existing RLS (quick_logs_all: for all using/with check is_member(baby_id)) covers the new columns unchanged.

-- Replace the kind CHECK. Looked up by definition because its auto-generated name isn't pinned anywhere.
do $$
declare c text;
begin
  select conname into c from pg_constraint
   where conrelid = 'quick_logs'::regclass and contype = 'c'
     and pg_get_constraintdef(oid) like '%kind%pee%';
  if c is not null then
    execute format('alter table quick_logs drop constraint %I', c);
  end if;
end $$;

alter table quick_logs add constraint quick_logs_kind_check
  check (kind in ('pee','poop','feed','milk'));

alter table quick_logs
  add column milk_type text check (milk_type in ('breast','formula')),
  add column milk_state text check (milk_state in ('fresh','warmed','leftover')),
  add column milk_location text check (milk_location in ('room','fridge')),
  add column discard_by timestamptz,
  add column milk_closed_at timestamptz,
  add column milk_closed_reason text check (milk_closed_reason in ('finished','discarded'));

-- Milk rows need type + state (and a location exactly when fresh); other kinds must leave them empty.
alter table quick_logs add constraint quick_logs_milk_fields_check check (
  (kind = 'milk'
     and milk_type is not null and milk_state is not null
     and ((milk_state = 'fresh') = (milk_location is not null)))
  or
  (kind <> 'milk'
     and milk_type is null and milk_state is null and milk_location is null
     and discard_by is null and milk_closed_at is null and milk_closed_reason is null)
);

-- Open milk, soonest discard first: serves Milk watch and a future "expiring soon" job.
create index quick_logs_open_milk_idx on quick_logs (baby_id, discard_by)
  where kind = 'milk' and milk_closed_at is null;
