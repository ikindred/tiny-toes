-- Baby profile photo: storage path inside the private baby-media bucket (<baby_id>/avatar-<uuid>.jpg).
-- No RLS change: babies_update (using is_member(id)) already lets any member update the row, and the
-- baby-media storage policies already cover <baby_id>/ folders for members.
alter table babies add column if not exists avatar_path text;
