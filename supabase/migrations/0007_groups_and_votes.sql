-- Groups: each member competes with one chosen goal. A group keeps "marks" (who
-- checked in, and whether the target was met) so earned points stay after a goal is
-- removed. The words and photos stay with the goal and disappear with it.
create table public.groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 60),
  prize text not null default '' check (char_length(prize) <= 300),
  created_at timestamptz not null default now()
);
create table public.group_members (
  group_id uuid not null references public.groups on delete cascade,
  person uuid not null references public.profiles on delete cascade,
  goal_id uuid references public.goals on delete set null,
  -- The first week of that goal the group may see.
  from_week date,
  joined_week date not null,
  -- Kept after someone leaves, so past weeks still count the same way.
  left_week date,
  primary key (group_id, person)
);
create index on public.group_members (person);
create index on public.group_members (goal_id);
create table public.group_invites (
  group_id uuid not null references public.groups on delete cascade,
  person uuid not null references public.profiles on delete cascade,
  inviter uuid not null references public.profiles on delete cascade,
  created_at timestamptz not null default now(),
  primary key (group_id, person)
);
create index on public.group_invites (person);
create index on public.group_invites (inviter);
create table public.group_marks (
  group_id uuid not null references public.groups on delete cascade,
  person uuid not null references public.profiles on delete cascade,
  week_start date not null,
  goal_id uuid references public.goals on delete set null,
  met boolean not null,
  primary key (group_id, person, week_start)
);
create index on public.group_marks (person);
create index on public.group_marks (goal_id);
create table public.group_reactions (
  group_id uuid not null,
  owner uuid not null,
  week_start date not null,
  person uuid not null references public.profiles on delete cascade,
  kind text not null check (kind in ('upvote', 'needs more proof')),
  primary key (group_id, owner, week_start, person),
  foreign key (group_id, owner, week_start) references public.group_marks on delete cascade,
  check (person <> owner)
);
create index on public.group_reactions (person);
create table public.group_votes (
  group_id uuid not null,
  week_start date not null,
  voter uuid not null references public.profiles on delete cascade,
  candidate uuid not null,
  primary key (group_id, week_start, voter),
  foreign key (group_id, candidate, week_start) references public.group_marks on delete cascade,
  check (voter <> candidate)
);
create index on public.group_votes (voter);
create index on public.group_votes (group_id, candidate, week_start);

-- True for the Monday of the week it is right now somewhere on Earth.
create function private.current_week(week date) returns boolean
language sql stable set search_path = '' as $$
  select week in (
    date_trunc('week', (now() at time zone 'utc') - interval '12 hours')::date,
    date_trunc('week', (now() at time zone 'utc') + interval '14 hours')::date
  );
$$;
create function private.in_group(target uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.group_members
    where group_id = target and person = auth.uid() and left_week is null
  );
$$;
create function private.asked_to_join(target uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.group_invites where group_id = target and person = auth.uid());
$$;
create function private.shares_group(other uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.group_members me join public.group_members them using (group_id)
    where me.person = auth.uid() and me.left_week is null
      and them.person = other and them.left_week is null
  );
$$;
create function private.member_count(target uuid) returns int
language sql stable security definer set search_path = '' as $$
  select count(*)::int from public.group_members
  where group_id = target and left_week is null
    and (private.in_group(target) or private.asked_to_join(target));
$$;
-- Totals only. Who voted for whom stays private.
create function private.vote_counts(target uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('week', week_start, 'person', candidate, 'votes', n)), '[]')
  from (
    select week_start, candidate, count(*)::int as n from public.group_votes
    where group_id = target and private.in_group(target) group by 1, 2
  ) totals;
$$;

create function private.put_mark(target uuid, who uuid, week date, goal uuid, hit boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  -- Proof given for one goal doesn't carry over to another.
  delete from public.group_reactions r using public.group_marks m
  where m.group_id = target and m.person = who and m.week_start = week
    and m.goal_id is distinct from goal
    and r.group_id = m.group_id and r.owner = m.person and r.week_start = m.week_start;
  insert into public.group_marks (group_id, person, week_start, goal_id, met)
  values (target, who, week, goal, hit)
  on conflict (group_id, person, week_start) do update set goal_id = excluded.goal_id, met = excluded.met;
end;
$$;
-- Old weeks can't be filled in for points.
create function private.mark_groups() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if private.current_week(new.week_start) then
    perform private.put_mark(m.group_id, m.person, new.week_start, new.goal_id, new.met)
    from public.group_members m
    where m.goal_id = new.goal_id and m.left_week is null and m.from_week <= new.week_start;
  end if;
  return new;
end;
$$;
create trigger mark_groups after insert or update of met on public.entries
  for each row execute function private.mark_groups();

-- A group goes once its last member has.
create function private.drop_empty_group() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.group_members where group_id = old.group_id and left_week is null) then
    delete from public.groups where id = old.group_id;
  end if;
  return null;
end;
$$;
create trigger drop_empty_group after delete or update of left_week on public.group_members
  for each row execute function private.drop_empty_group();

create function public.create_group(name text, prize text, week date) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  made uuid;
begin
  if not private.current_week(week) then raise exception 'Not this week'; end if;
  if (select count(*) from public.group_members where person = auth.uid() and left_week is null) >= 20 then
    raise exception 'Too many groups';
  end if;
  insert into public.groups (name, prize) values (btrim(create_group.name), btrim(create_group.prize))
  returning id into made;
  insert into public.group_members (group_id, person, joined_week) values (made, auth.uid(), week);
  return made;
end;
$$;
-- The group writes its name and prize together, so any member can change them.
create function public.edit_group(target uuid, name text, prize text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.in_group(target) then raise exception 'Not in this group'; end if;
  update public.groups g set name = btrim(edit_group.name), prize = btrim(edit_group.prize) where g.id = target;
end;
$$;
create function public.invite_to_group(target uuid, pal uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.in_group(target) or not private.is_pal(pal) then raise exception 'Not allowed'; end if;
  if exists (select 1 from public.group_members where group_id = target and person = pal and left_week is null) then
    return;
  end if;
  perform 1 from public.groups where id = target for update;
  if (select count(*) from public.group_members where group_id = target and left_week is null)
    + (select count(*) from public.group_invites where group_id = target) >= 30 then
    raise exception 'This group is full';
  end if;
  insert into public.group_invites (group_id, person, inviter) values (target, pal, auth.uid())
  on conflict do nothing;
end;
$$;
create function public.answer_group_invite(target uuid, yes boolean, week date) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if yes and not private.current_week(week) then raise exception 'Not this week'; end if;
  delete from public.group_invites where group_id = target and person = auth.uid();
  if not found then
    if yes then raise exception 'This invite is no longer open'; end if;
    return;
  end if;
  if yes then
    insert into public.group_members (group_id, person, joined_week) values (target, auth.uid(), week)
    on conflict (group_id, person) do update set left_week = null;
  end if;
end;
$$;
create function public.leave_group(target uuid) returns void
language sql security definer set search_path = '' as $$
  update public.group_members
  set left_week = date_trunc('week', now())::date, goal_id = null, from_week = null
  where group_id = target and person = auth.uid() and left_week is null;
$$;
-- Pass no goal to stop showing one. Points already earned stay.
create function public.set_group_goal(target uuid, goal uuid, week date) returns void
language plpgsql security definer set search_path = '' as $$
declare
  hit boolean;
begin
  if not private.in_group(target) or not private.current_week(week)
    or (goal is not null and not private.owns_goal(goal)) then
    raise exception 'Not allowed';
  end if;
  update public.group_members set goal_id = goal, from_week = case when goal is not null then week end
  where group_id = target and person = auth.uid() and goal_id is distinct from goal;
  select met into hit from public.entries where goal_id = goal and week_start = week;
  if found then perform private.put_mark(target, auth.uid(), week, goal, hit); end if;
end;
$$;
create function public.react_in_group(target uuid, owner uuid, week date, kind text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.in_group(target) or owner = auth.uid()
    or not (private.current_week(week) or private.current_week(week + 7)) then
    raise exception 'Not allowed';
  end if;
  if kind is null then
    delete from public.group_reactions r
    where r.group_id = target and r.owner = react_in_group.owner and r.week_start = week and r.person = auth.uid();
  else
    insert into public.group_reactions (group_id, owner, week_start, person, kind)
    values (target, react_in_group.owner, week, auth.uid(), react_in_group.kind)
    on conflict on constraint group_reactions_pkey do update set kind = excluded.kind;
  end if;
end;
$$;
create function public.vote_in_group(target uuid, candidate uuid, week date) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.in_group(target) or not private.current_week(week) or candidate = auth.uid()
    or (select count(*) from public.group_members where group_id = target and left_week is null) < 3
    or not exists (
      select 1 from public.group_members
      where group_id = target and person = candidate and left_week is null
    ) then
    raise exception 'Not allowed';
  end if;
  insert into public.group_votes (group_id, week_start, voter, candidate)
  values (target, week, auth.uid(), vote_in_group.candidate)
  on conflict on constraint group_votes_pkey do update set candidate = excluded.candidate;
end;
$$;

revoke all on public.groups, public.group_members, public.group_invites, public.group_marks,
  public.group_reactions, public.group_votes from public, anon, authenticated;
grant select on public.groups, public.group_members, public.group_invites, public.group_marks,
  public.group_reactions, public.group_votes to authenticated;
alter table public.groups enable row level security;
alter table public.group_members enable row level security;
alter table public.group_invites enable row level security;
alter table public.group_marks enable row level security;
alter table public.group_reactions enable row level security;
alter table public.group_votes enable row level security;
create policy "members and invited" on public.groups for select to authenticated
  using (private.in_group(id) or private.asked_to_join(id));
create policy "members" on public.group_members for select to authenticated using (private.in_group(group_id));
create policy "members and invited" on public.group_invites for select to authenticated
  using (person = auth.uid() or private.in_group(group_id));
create policy "members" on public.group_marks for select to authenticated using (private.in_group(group_id));
create policy "members" on public.group_reactions for select to authenticated using (private.in_group(group_id));
create policy "own vote" on public.group_votes for select to authenticated
  using (voter = auth.uid() and private.in_group(group_id));

-- People in a group see each other's names, and the goal each one chose for it.
drop policy "read own and pals" on public.profiles;
create policy "read own, pals and groups" on public.profiles for select to authenticated
  using (id = auth.uid() or private.is_pal(id) or private.shares_group(id));
create or replace function private.shared_with_me(goal uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.goal_shares where goal_id = goal and pal = auth.uid())
    or exists (
      select 1 from public.group_members m
      where m.goal_id = goal and m.left_week is null and private.in_group(m.group_id)
    );
$$;
create or replace function private.can_read_entry(goal uuid, week date, created timestamptz) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.goal_shares s
    where s.goal_id = goal and s.pal = auth.uid() and private.pal_sees_entry(s.from_week, week)
  ) or exists (
    select 1 from public.group_members m
    where m.goal_id = goal and m.left_week is null and m.from_week <= week and private.in_group(m.group_id)
  );
$$;

-- Everything the Groups tab needs. Runs as the reader, so the rules above decide.
create function public.my_groups() returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'groups', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', g.id, 'name', g.name, 'prize', g.prize,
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
      select coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'name', g.name, 'from', p.username,
        'members', private.member_count(g.id)) order by i.created_at), '[]')
      from public.group_invites i join public.groups g on g.id = i.group_id
        join public.profiles p on p.id = i.inviter
      where i.person = auth.uid())
  );
$$;

revoke all on function private.current_week(date), private.in_group(uuid), private.asked_to_join(uuid),
  private.shares_group(uuid), private.member_count(uuid), private.vote_counts(uuid),
  private.put_mark(uuid, uuid, date, uuid, boolean), private.mark_groups(), private.drop_empty_group() from public;
grant execute on function private.in_group(uuid), private.asked_to_join(uuid), private.shares_group(uuid),
  private.member_count(uuid), private.vote_counts(uuid) to authenticated;
revoke all on function public.create_group(text, text, date), public.edit_group(uuid, text, text),
  public.invite_to_group(uuid, uuid), public.answer_group_invite(uuid, boolean, date), public.leave_group(uuid),
  public.set_group_goal(uuid, uuid, date), public.react_in_group(uuid, uuid, date, text),
  public.vote_in_group(uuid, uuid, date), public.my_groups() from public, anon;
grant execute on function public.create_group(text, text, date), public.edit_group(uuid, text, text),
  public.invite_to_group(uuid, uuid), public.answer_group_invite(uuid, boolean, date), public.leave_group(uuid),
  public.set_group_goal(uuid, uuid, date), public.react_in_group(uuid, uuid, date, text),
  public.vote_in_group(uuid, uuid, date), public.my_groups() to authenticated;
