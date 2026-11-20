-- Diaper change tracking on quick logs. Additive: existing rows get diaper_changed = false and keep working.

-- A pee or poop log can be tagged "changed diaper".
alter table quick_logs add column if not exists diaper_changed boolean not null default false;

-- A dry change (no pee or poop) is its own kind. Widen the named kind CHECK; existing rows stay valid.
alter table quick_logs drop constraint if exists quick_logs_kind_check;
alter table quick_logs add constraint quick_logs_kind_check
  check (kind in ('pee','poop','feed','milk','diaper_change'));

-- The tag only makes sense on pee and poop rows (a diaper_change log is a change by definition).
alter table quick_logs drop constraint if exists quick_logs_diaper_changed_check;
alter table quick_logs add constraint quick_logs_diaper_changed_check
  check (not diaper_changed or kind in ('pee','poop'));

-- Serves "last diaper change": the newest tagged pee/poop or dry change for a baby.
create index if not exists quick_logs_diaper_idx on quick_logs (baby_id, logged_at desc)
  where diaper_changed or kind = 'diaper_change';
