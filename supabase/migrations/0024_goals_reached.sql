-- How often a weekly target was met on goals that have since been deleted. Targets on
-- goals that still exist are counted from their check-ins.
alter table public.active_weeks add column reached integer not null default 0;
create or replace function private.keep_streak_kind() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  seen boolean := exists (select 1 from public.goal_shares where goal_id = old.id)
    or exists (select 1 from public.group_members where goal_id = old.id and left_week is null);
begin
  -- When the whole account is going, its weeks go too.
  if not exists (select 1 from public.profiles where id = old.owner) then return old; end if;
  update public.active_weeks a set was_shared = a.was_shared or seen, was_private = a.was_private or not seen,
    reached = a.reached + e.met::int
  from public.entries e
  where a.person = old.owner and e.goal_id = old.id and e.week_start = a.week_start;
  return old;
end;
$$;
