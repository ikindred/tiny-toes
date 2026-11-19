-- Milk: freezer storage, thawed state, thaw method. Widens CHECKs only; existing rows stay valid
-- (they have no thaw method, no 'thawed' state and no 'freezer' location).

alter table quick_logs
  add column milk_thaw_method text
    constraint quick_logs_milk_thaw_method_check check (milk_thaw_method in ('fridge','room'));

alter table quick_logs drop constraint if exists quick_logs_milk_state_check;
alter table quick_logs add constraint quick_logs_milk_state_check
  check (milk_state in ('fresh','warmed','leftover','thawed'));

alter table quick_logs drop constraint if exists quick_logs_milk_location_check;
alter table quick_logs add constraint quick_logs_milk_location_check
  check (milk_location in ('room','fridge','freezer'));

alter table quick_logs drop constraint if exists quick_logs_milk_fields_check;
alter table quick_logs add constraint quick_logs_milk_fields_check check (
  (kind = 'milk'
     and milk_type is not null and milk_state is not null
     and ((milk_state = 'fresh') = (milk_location is not null))
     and ((milk_state = 'thawed') = (milk_thaw_method is not null))
     and not (milk_type = 'formula' and (milk_location = 'freezer' or milk_state = 'thawed')))
  or
  (kind <> 'milk'
     and milk_type is null and milk_state is null and milk_location is null and milk_thaw_method is null
     and discard_by is null and milk_closed_at is null and milk_closed_reason is null)
);
