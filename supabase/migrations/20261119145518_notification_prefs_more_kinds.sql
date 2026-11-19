-- Per-kind toggles for the birthday and milk-expiring emails. Additive only; existing rows keep working
-- and every new toggle defaults to on, which matches "no row means enabled".
alter table notification_prefs
  add column if not exists birthday_monthly boolean not null default true,
  add column if not exists birthday_yearly boolean not null default true,
  add column if not exists milk_expiring boolean not null default true;
