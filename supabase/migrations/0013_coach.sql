-- Each coach reply costs money, so messages are counted: 30 a day each, 300 a day in
-- all. Only the count is kept, never what was said.
create table public.coach_turns (
  person uuid not null references public.profiles on delete cascade,
  day date not null,
  used int not null,
  primary key (person, day)
);
create index on public.coach_turns (day);
alter table public.coach_turns enable row level security;
revoke all on public.coach_turns from public, anon, authenticated;

-- Counts one message and returns your goal for the coach to read. Null means a limit is reached.
create function public.take_coach_turn(goal uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  today date := (now() at time zone 'utc')::date;
begin
  if goal is not null and not private.owns_goal(goal) then raise exception 'Not your goal'; end if;
  perform pg_advisory_xact_lock(hashtext('coach'));
  delete from public.coach_turns where day < today - 7;
  if (select coalesce(sum(used), 0) from public.coach_turns where day = today) >= 300
    or (select used from public.coach_turns where person = auth.uid() and day = today) >= 30 then
    return null;
  end if;
  insert into public.coach_turns as t (person, day, used) values (auth.uid(), today, 1)
  on conflict (person, day) do update set used = t.used + 1;
  return jsonb_build_object('goal', (
    select jsonb_build_object('title', g.title, 'target', g.target, 'recent', (
      select coalesce(jsonb_agg(jsonb_build_object('week', e.week_start, 'did', e.text, 'met', e.met, 'next', e.next)
        order by e.week_start), '[]')
      from (select * from public.entries where goal_id = g.id order by week_start desc limit 3) e))
    from public.goals g where g.id = goal));
end;
$$;
revoke all on function public.take_coach_turn(uuid) from public, anon;
grant execute on function public.take_coach_turn(uuid) to authenticated;
