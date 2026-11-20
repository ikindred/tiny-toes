-- Per-medication switch for the email reminders. On by default, so existing medications keep reminding as before.
-- The times column is unchanged (a list of "HH:MM" strings); old or unreadable values are handled by the app.

alter table medications add column if not exists email_reminder boolean not null default true;
