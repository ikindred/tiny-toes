-- A diary entry holds at most 10 photos (MAX_PHOTOS_PER_ENTRY in lib/photo-limit.ts).
-- Older entries that already have more than 10 stay as they are: they may keep their photos or shrink, never grow.
-- A trigger is used instead of a check constraint, because a check would also reject saving the text of such an entry.

create or replace function entries_photo_limit() returns trigger
language plpgsql set search_path = public as $$
declare
  new_count int := coalesce(cardinality(new.photo_paths), 0);
  old_count int := case when tg_op = 'UPDATE' then coalesce(cardinality(old.photo_paths), 0) else 0 end;
begin
  if new_count > 10 and new_count > old_count then
    raise exception 'entry_photo_limit';
  end if;
  return new;
end $$;

drop trigger if exists entries_photo_limit on entries;
create trigger entries_photo_limit before insert or update of photo_paths on entries
  for each row execute function entries_photo_limit();
