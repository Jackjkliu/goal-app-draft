-- Lets a goal change between weekly and daily. Nothing is converted or deleted: check-ins and
-- ticked days stay in their own tables, so each streak picks up from its own history.
alter table public.goals
  -- When it last changed, so a goal that just became weekly isn't late for a check-in.
  add column switched_at timestamptz,
  -- What it aimed for as the other kind, ready for when it changes back.
  add column other_target text not null default '' check (char_length(other_target) <= 1000);

create function public.switch_goal(goal uuid, to_daily boolean, aim text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  was boolean;
begin
  select g.daily into was from public.goals g where g.id = goal and g.owner = auth.uid() for update;
  if not found then raise exception 'Not your goal' using errcode = '42501'; end if;
  -- A second tap, or another phone that was quicker.
  if was = to_daily then return; end if;
  -- Each kind has its own place in a group. Points already earned stay.
  if to_daily then
    update public.group_members set goal_id = null, from_week = null where goal_id = goal;
  else
    update public.group_members set daily_goal = null, daily_from = null where daily_goal = goal;
  end if;
  update public.goals g set daily = to_daily, switched_at = now(), other_target = g.target,
    -- With check-ins, the first target belongs to the first week, so it goes back as it was.
    target = case when not to_daily and exists (select 1 from public.entries e where e.goal_id = goal)
      then g.other_target else btrim(aim) end
  where g.id = goal;
  -- After a check-in, a weekly target comes from the latest one's next step.
  if not to_daily and btrim(aim) <> '' then
    update public.entries e set next = btrim(aim) where e.goal_id = goal
      and e.week_start = (select max(l.week_start) from public.entries l where l.goal_id = goal);
  end if;
end;
$$;
revoke all on function public.switch_goal(uuid, boolean, text) from public, anon;
grant execute on function public.switch_goal(uuid, boolean, text) to authenticated;
