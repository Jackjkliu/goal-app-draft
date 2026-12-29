-- A daily goal is ticked off one day at a time instead of checked in on weekly. It never
-- counts in a group, and pals see only the days its owner chose to share.
alter table public.goals add column daily boolean not null default false;
-- Chosen once, so a goal can't end up with both kinds of history.
grant insert (daily) on public.goals to authenticated;

create table public.goal_days (
  goal_id uuid not null references public.goals on delete cascade,
  day date not null,
  note text not null default '' check (char_length(note) <= 300),
  shared boolean not null default false,
  -- Days in a row up to this one, saved when it's shared. Pals can't count the private ones.
  run int,
  created_at timestamptz not null default now(),
  primary key (goal_id, day)
);
revoke all on public.goal_days from public, anon, authenticated;
grant select, delete, insert (goal_id, day), update (note, shared) on public.goal_days to authenticated;
alter table public.goal_days enable row level security;

-- Today or yesterday, wherever in the world that is.
create function private.may_tick(goal uuid, day date) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.goals g where g.id = goal and g.owner = auth.uid() and g.daily)
    and day between ((now() at time zone 'utc') - interval '12 hours')::date - 1
      and ((now() at time zone 'utc') + interval '14 hours')::date;
$$;
revoke all on function private.may_tick(uuid, date) from public;
grant execute on function private.may_tick(uuid, date) to authenticated;
create policy "own, or shared with me" on public.goal_days for select to authenticated
  using (private.owns_goal(goal_id) or (shared and private.shared_with_me(goal_id)));
create policy "tick own" on public.goal_days for insert to authenticated
  with check (private.may_tick(goal_id, day));
create policy "share own" on public.goal_days for update to authenticated
  using (private.owns_goal(goal_id)) with check (private.owns_goal(goal_id));
create policy "undo own" on public.goal_days for delete to authenticated using (private.owns_goal(goal_id));

create function private.count_run() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not new.shared then
    new.run := null;
  elsif not old.shared then
    select 1 + count(*) into new.run from (
      select d.day, row_number() over (order by d.day desc)::int as back
      from public.goal_days d where d.goal_id = new.goal_id and d.day < new.day
    ) earlier where earlier.day = new.day - earlier.back;
  end if;
  return new;
end;
$$;
create trigger count_run before update on public.goal_days for each row execute function private.count_run();

create function private.keep_daily_apart() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.goal_id is not null and exists (select 1 from public.goals where id = new.goal_id and daily) then
    raise exception 'Daily goals have no weekly check-ins or group points' using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger weekly_only before insert on public.entries
  for each row execute function private.keep_daily_apart();
create trigger weekly_only before insert or update of goal_id on public.group_members
  for each row execute function private.keep_daily_apart();
revoke all on function private.count_run(), private.keep_daily_apart() from public;
