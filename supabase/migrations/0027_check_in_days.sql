-- An optional day of the week to check in on, Monday as 1, and whether pals who can see the
-- goal are told it could use a nudge after a missed week. Off unless the owner turns it on,
-- so goals made before this, or on an older app, don't start telling anyone.
alter table public.goals
  add column check_in_day smallint check (check_in_day between 1 and 7),
  add column nudge_me boolean not null default false;
grant insert (check_in_day, nudge_me), update (check_in_day, nudge_me) on public.goals to authenticated;
