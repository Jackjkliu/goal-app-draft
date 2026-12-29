-- An optional setting: each member picks one of their own daily goals to do with the group.
-- It earns no points. The group sees the goal's name and the days it was done, from the
-- week it was picked. Notes and photos stay with the goal's own sharing.
alter table public.groups add column daily boolean not null default false;
alter table public.group_members add column daily_goal uuid references public.goals on delete set null,
  add column daily_from date;
create index on public.group_members (daily_goal);

create function private.group_dailies(target uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('person', m.person, 'goal', o.id, 'title', o.title,
    'days', (select coalesce(jsonb_agg(d.day order by d.day), '[]') from public.goal_days d
      where d.goal_id = o.id and d.day >= m.daily_from and d.day > now()::date - 15)) order by m.person), '[]')
  from public.group_members m join public.groups g on g.id = m.group_id and g.daily
    join public.goals o on o.id = m.daily_goal
  -- Goals have a target too, so this one says whose it is.
  where m.group_id = group_dailies.target and m.left_week is null and private.in_group(group_dailies.target);
$$;

-- Turning it off clears what everyone picked, so nothing is shown again without being asked.
create function public.let_group_daily(target uuid, yes boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.groups g set daily = yes
  where g.id = target and private.in_group(target) and (g.members_edit or g.admin = auth.uid());
  if not found then raise exception 'Not allowed'; end if;
  if not yes then
    update public.group_members set daily_goal = null, daily_from = null where group_id = target and daily_goal is not null;
  end if;
end;
$$;
-- Pass no goal to stop showing one.
create function public.set_group_daily(target uuid, goal uuid, week date) returns void
language plpgsql security definer set search_path = '' as $$
begin
  -- Waits for the setting if it's being changed right now.
  perform 1 from public.groups where id = target and daily for share;
  if not found or not private.in_group(target) or not private.current_week(week)
    or (goal is not null and not exists (
      select 1 from public.goals o where o.id = goal and o.owner = auth.uid() and o.daily)) then
    raise exception 'Not allowed';
  end if;
  update public.group_members set daily_goal = goal, daily_from = case when goal is not null then week end
  where group_id = target and person = auth.uid() and daily_goal is distinct from goal;
end;
$$;
create or replace function public.leave_group(target uuid) returns void
language sql security definer set search_path = '' as $$
  update public.group_members
  set left_week = date_trunc('week', now())::date, goal_id = null, from_week = null, daily_goal = null, daily_from = null
  where group_id = target and person = auth.uid() and left_week is null;
$$;

create or replace function public.my_groups() returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'groups', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', g.id, 'name', g.name, 'prize', g.prize, 'description', g.description, 'color', g.color, 'photo', g.photo, 'fade', g.photo_fade,
        'admin', g.admin, 'membersEdit', g.members_edit,
        'daily', g.daily, 'dailies', private.group_dailies(g.id),
        'chat', (select max(c.id) from public.group_messages c where c.group_id = g.id and c.author <> auth.uid()),
        'members', (select jsonb_agg(jsonb_build_object('id', m.person, 'goal', m.goal_id,
            'joined', m.joined_week, 'left', m.left_week) order by m.joined_week, m.person)
          from public.group_members m where m.group_id = g.id),
        'marks', (select coalesce(jsonb_agg(jsonb_build_object('person', k.person, 'week', k.week_start,
            'met', k.met, 'goal', k.goal_id)), '[]')
          from public.group_marks k where k.group_id = g.id),
        'reactions', (select coalesce(jsonb_agg(jsonb_build_object('owner', r.owner, 'week', r.week_start,
            'person', r.person, 'kind', r.kind)), '[]')
          from public.group_reactions r where r.group_id = g.id),
        'votes', private.vote_counts(g.id),
        'myVotes', (select coalesce(jsonb_agg(jsonb_build_object('week', v.week_start,
            'person', v.candidate)), '[]')
          from public.group_votes v where v.group_id = g.id),
        'invited', (select coalesce(jsonb_agg(i.person), '[]')
          from public.group_invites i where i.group_id = g.id)
      ) order by g.created_at), '[]')
      from public.groups g where private.in_group(g.id)),
    'invites', (
      select coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'name', g.name, 'description', g.description, 'color', g.color, 'photo', g.photo, 'fade', g.photo_fade, 'from', p.username,
        'members', private.member_count(g.id)) order by i.created_at), '[]')
      from public.group_invites i join public.groups g on g.id = i.group_id
        join public.profiles p on p.id = i.inviter
      where i.person = auth.uid())
  );
$$;

revoke all on function private.group_dailies(uuid) from public;
grant execute on function private.group_dailies(uuid) to authenticated;
revoke all on function public.let_group_daily(uuid, boolean), public.set_group_daily(uuid, uuid, date) from public, anon;
grant execute on function public.let_group_daily(uuid, boolean), public.set_group_daily(uuid, uuid, date) to authenticated;
