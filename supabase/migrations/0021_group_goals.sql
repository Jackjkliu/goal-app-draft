-- A goal a whole group does together, every day or every week. The group streak grows
-- when everyone who counts has done it.
create table public.group_goals (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups on delete cascade,
  maker uuid references public.profiles on delete set null,
  title text not null check (char_length(btrim(title)) between 1 and 140),
  target text not null default '' check (char_length(target) <= 140),
  color text not null default 'moss' check (char_length(color) <= 20),
  photo text,
  photo_fade boolean not null default true,
  daily boolean not null,
  finish_by date,
  created_at timestamptz not null default now()
);
create index on public.group_goals (group_id);
create index on public.group_goals (maker);
-- Who did it, by day or by the Monday of the week.
create table public.group_goal_marks (
  goal_id uuid not null references public.group_goals on delete cascade,
  person uuid not null references public.profiles on delete cascade,
  day date not null,
  primary key (goal_id, day, person)
);
create index on public.group_goal_marks (person);
-- Days or weeks everyone did it. Saved right then, so people joining or leaving later
-- can't change the past.
create table public.group_goal_wins (
  goal_id uuid not null references public.group_goals on delete cascade,
  day date not null,
  primary key (goal_id, day)
);
alter table public.group_goals enable row level security;
alter table public.group_goal_marks enable row level security;
alter table public.group_goal_wins enable row level security;
revoke all on public.group_goals, public.group_goal_marks, public.group_goal_wins from public, anon, authenticated;
grant select on public.group_goals, public.group_goal_marks, public.group_goal_wins to authenticated;
create policy "members" on public.group_goals for select to authenticated using (private.in_group(group_id));
create policy "members" on public.group_goal_marks for select to authenticated
  using (exists (select 1 from public.group_goals g where g.id = goal_id));
create policy "members" on public.group_goal_wins for select to authenticated
  using (exists (select 1 from public.group_goals g where g.id = goal_id));

-- Everyone in the group, with the first day or week they count for. Someone who joins
-- later starts with the next one. Null means they were there when the goal was made.
create function private.goal_roster(goal uuid) returns table (person uuid, starts date)
language sql stable security definer set search_path = '' as $$
  select m.person, case
    when m.joined_at <= g.created_at then null
    when g.daily then (m.joined_at at time zone 'utc')::date + 1
    else date_trunc('week', m.joined_at at time zone 'utc')::date + 7 end
  from public.group_goals g join public.group_members m on m.group_id = g.group_id and m.left_week is null
  where g.id = goal_roster.goal;
$$;
create function private.all_done(goal uuid, day date) returns boolean
language sql stable security definer set search_path = '' as $$
  select count(*) > 0 and count(*) = count(k.person)
  from private.goal_roster(all_done.goal) r
    left join public.group_goal_marks k on k.goal_id = all_done.goal and k.day = all_done.day and k.person = r.person
  where r.starts is null or r.starts <= all_done.day;
$$;
create function private.open_period(is_daily boolean, day date) returns boolean
language sql stable set search_path = '' as $$
  select case when is_daily then day between ((now() at time zone 'utc') - interval '12 hours')::date - 1
      and ((now() at time zone 'utc') + interval '14 hours')::date
    else private.current_week(day) end;
$$;

create function public.mark_group_goal(goal uuid, day date, yes boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  about public.group_goals;
begin
  -- One at a time, so two people finishing together both get counted.
  select * into about from public.group_goals g where g.id = goal for update;
  if not found or not private.in_group(about.group_id) or not private.open_period(about.daily, day) then
    raise exception 'Not allowed';
  end if;
  if yes then
    insert into public.group_goal_marks (goal_id, person, day) values (goal, auth.uid(), mark_group_goal.day)
    on conflict do nothing;
  else
    delete from public.group_goal_marks k
    where k.goal_id = goal and k.person = auth.uid() and k.day = mark_group_goal.day;
  end if;
  if private.all_done(goal, day) then
    insert into public.group_goal_wins (goal_id, day) values (goal, mark_group_goal.day) on conflict do nothing;
  elsif not yes then
    delete from public.group_goal_wins w where w.goal_id = goal and w.day = mark_group_goal.day;
  end if;
end;
$$;

-- When the last person missing leaves, everyone who stayed has done it.
create function private.settle_after_leaving() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  g record;
begin
  for g in select o.id, o.daily from public.group_goals o join public.groups r on r.id = o.group_id
    where o.group_id = old.group_id order by o.id for update of o
  loop
    insert into public.group_goal_wins (goal_id, day)
    select g.id, k.day from (select distinct m.day from public.group_goal_marks m where m.goal_id = g.id) k
    where private.open_period(g.daily, k.day) and private.all_done(g.id, k.day)
    on conflict do nothing;
  end loop;
  return null;
end;
$$;
create trigger settle_after_leaving after update of left_week on public.group_members for each row
  when (old.left_week is null and new.left_week is not null) execute function private.settle_after_leaving();
create trigger settle_after_removal after delete on public.group_members
  for each row execute function private.settle_after_leaving();

create function public.create_group_goal(target uuid, title text, aim text, color text, photo text, fade boolean,
  daily boolean, finish_by date default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  made uuid;
begin
  if not private.in_group(target) then raise exception 'Not in this group'; end if;
  perform 1 from public.groups g where g.id = target for update;
  if (select count(*) from public.group_goals g where g.group_id = create_group_goal.target) >= 10 then
    raise exception 'Too many goals';
  end if;
  if not private.photo_of(create_group_goal.photo, auth.uid()) then
    raise exception 'Not your photo' using errcode = '23514';
  end if;
  insert into public.group_goals (group_id, maker, title, target, color, photo, photo_fade, daily, finish_by)
  values (target, auth.uid(), create_group_goal.title, aim, create_group_goal.color, create_group_goal.photo, fade,
    create_group_goal.daily, create_group_goal.finish_by)
  returning id into made;
  return made;
end;
$$;
-- Whoever made the goal looks after it. Once they've left, anyone in the group can.
create function private.may_change_goal(goal uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.group_goals g where g.id = goal and private.in_group(g.group_id)
    and (g.maker = auth.uid() or not exists (select 1 from public.group_members m
      where m.group_id = g.group_id and m.person = g.maker and m.left_week is null)));
$$;
create function public.edit_group_goal(goal uuid, title text, aim text, color text, photo text, fade boolean,
  finish_by date default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.may_change_goal(goal) then raise exception 'Not allowed'; end if;
  if not private.photo_of(edit_group_goal.photo, auth.uid())
    and edit_group_goal.photo is distinct from (select g.photo from public.group_goals g where g.id = goal) then
    raise exception 'Not your photo' using errcode = '23514';
  end if;
  update public.group_goals g set title = edit_group_goal.title, target = aim, color = edit_group_goal.color,
    photo = edit_group_goal.photo, photo_fade = fade, finish_by = edit_group_goal.finish_by where g.id = goal;
end;
$$;
create function public.delete_group_goal(goal uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.may_change_goal(goal) then raise exception 'Not allowed'; end if;
  delete from public.group_goals g where g.id = goal;
end;
$$;

create function public.my_group_goals() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', g.id, 'group', g.group_id, 'maker', g.maker, 'title', g.title, 'target', g.target, 'color', g.color,
    'photo', g.photo, 'fade', g.photo_fade, 'daily', g.daily, 'finishBy', g.finish_by,
    'roster', (select coalesce(jsonb_agg(jsonb_build_object('person', r.person, 'starts', r.starts) order by r.person), '[]')
      from private.goal_roster(g.id) r),
    'marks', (select coalesce(jsonb_agg(jsonb_build_object('person', k.person, 'day', k.day)), '[]')
      from public.group_goal_marks k where k.goal_id = g.id and k.day > (now() at time zone 'utc')::date - 15),
    'wins', (select coalesce(jsonb_agg(w.day order by w.day), '[]') from public.group_goal_wins w where w.goal_id = g.id)
  ) order by g.created_at), '[]')
  from public.group_goals g where private.in_group(g.group_id);
$$;

create or replace function private.photo_shown_to_me(file text) returns boolean
language sql stable set search_path = '' as $$
  select exists (select 1 from public.entries where photo = file)
    or exists (select 1 from public.goals where photo = file)
    or exists (select 1 from public.profiles where avatar = file or cover = file)
    or exists (select 1 from public.nudges where photo = file)
    or exists (select 1 from public.groups where photo = file)
    or exists (select 1 from public.group_goals where photo = file);
$$;

revoke all on function private.goal_roster(uuid), private.all_done(uuid, date),
  private.open_period(boolean, date), private.settle_after_leaving(), private.may_change_goal(uuid) from public;
revoke all on function public.mark_group_goal(uuid, date, boolean), public.delete_group_goal(uuid), public.my_group_goals(),
  public.create_group_goal(uuid, text, text, text, text, boolean, boolean, date),
  public.edit_group_goal(uuid, text, text, text, text, boolean, date) from public, anon;
grant execute on function public.mark_group_goal(uuid, date, boolean), public.delete_group_goal(uuid), public.my_group_goals(),
  public.create_group_goal(uuid, text, text, text, text, boolean, boolean, date),
  public.edit_group_goal(uuid, text, text, text, text, boolean, date) to authenticated;
