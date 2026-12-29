-- Weeks follow the sharer's own calendar, not UTC. Their app sends the Monday
-- that sharing starts from. The default only covers apps that don't send one.
alter table public.goal_shares
  add column from_week date not null default date_trunc('week', now())::date
  check (extract(isodow from from_week) = 1);
update public.goal_shares set from_week = date_trunc('week', shared_at)::date;
grant insert (from_week) on public.goal_shares to authenticated;

-- Same rule as before: everything from the week of sharing onward.
create function private.pal_sees_entry(from_week date, week_start date) returns boolean
language sql immutable set search_path = '' as $$
  select week_start >= from_week;
$$;
revoke all on function private.pal_sees_entry(date, date) from public;

create or replace function private.can_read_entry(goal uuid, week date, created timestamptz) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.goal_shares s
    where s.goal_id = goal and s.pal = auth.uid()
      and private.pal_sees_entry(s.from_week, week)
  );
$$;
drop function private.pal_sees_entry(timestamptz, date, timestamptz);

-- Lets the app list goals in the order they were made.
alter table public.goals add column created_at timestamptz not null default now();
