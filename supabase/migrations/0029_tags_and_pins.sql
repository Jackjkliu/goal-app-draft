-- How each person organizes their Me tab: one tag for a goal, and whether it stays at the top.
-- Kept apart from the goal itself, because pals can read a shared goal and its tag is private.
-- Everyone in a group goal has their own.
create table public.goal_marks (
  id bigint generated always as identity primary key,
  person uuid not null references public.profiles on delete cascade,
  goal_id uuid references public.goals on delete cascade,
  group_goal_id uuid references public.group_goals on delete cascade,
  tag text not null default '' check (char_length(tag) <= 20),
  pinned boolean not null default false,
  check (num_nonnulls(goal_id, group_goal_id) = 1),
  unique (person, goal_id),
  unique (person, group_goal_id)
);
create index on public.goal_marks (goal_id);
create index on public.goal_marks (group_goal_id);
revoke all on public.goal_marks from public, anon, authenticated;
grant select on public.goal_marks to authenticated;
alter table public.goal_marks enable row level security;
create policy "read own" on public.goal_marks for select to authenticated using (person = auth.uid());

-- For your own goals and your groups' goals. Anything left out stays as it was.
create function public.mark_goal(goal uuid, words text default null, pin boolean default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.goals g where g.id = goal and g.owner = auth.uid()) then
    insert into public.goal_marks as m (person, goal_id, tag, pinned)
    values (auth.uid(), goal, coalesce(btrim(words), ''), coalesce(pin, false))
    on conflict (person, goal_id) do update
      set tag = coalesce(btrim(words), m.tag), pinned = coalesce(pin, m.pinned);
  elsif exists (select 1 from public.group_goals g where g.id = goal and private.in_group(g.group_id)) then
    insert into public.goal_marks as m (person, group_goal_id, tag, pinned)
    values (auth.uid(), goal, coalesce(btrim(words), ''), coalesce(pin, false))
    on conflict (person, group_goal_id) do update
      set tag = coalesce(btrim(words), m.tag), pinned = coalesce(pin, m.pinned);
  else
    raise exception 'Not your goal' using errcode = '42501';
  end if;
end;
$$;
revoke all on function public.mark_goal(uuid, text, boolean) from public, anon;
grant execute on function public.mark_goal(uuid, text, boolean) to authenticated;
