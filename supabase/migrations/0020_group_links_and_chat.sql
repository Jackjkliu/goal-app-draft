-- A link that lets a whole group chat join one group, and messages between its members.
alter table public.invites add column group_id uuid references public.groups on delete cascade;
create index on public.invites (group_id);
-- Needed to turn off one group's links.
grant select (group_id) on public.invites to authenticated;

-- A group link stops working once the person who made it leaves the group.
create or replace function private.live_invite(token text) returns setof public.invites
language sql stable security definer set search_path = '' as $$
  select * from public.invites i
  where i.token_hash = sha256(convert_to(token, 'UTF8'))
    and i.expires_at > now()
    and i.uses < case when i.inviter is null then 1 else 50 end
    and (i.group_id is null or exists (
      select 1 from public.group_members m
      where m.group_id = i.group_id and m.person = i.inviter and m.left_week is null));
$$;

create function public.create_group_link(target uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare
  token text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  if not private.in_group(target) then raise exception 'Not in this group'; end if;
  insert into public.invites (inviter, token_hash, group_id)
  values (auth.uid(), sha256(convert_to(token, 'UTF8')), target);
  return token;
end;
$$;

-- Who a link is from and which group it opens. Nothing for people it wouldn't change anything for.
create function public.peek_link(token text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'from', case when i.inviter is null then 'Goal app' else p.username end,
    'group', case when g.id is not null then jsonb_build_object('id', g.id, 'name', g.name, 'members', n.total, 'full', n.total >= 30) end)
  from private.live_invite(token) i
    left join public.profiles p on p.id = i.inviter
    left join public.groups g on g.id = i.group_id
    left join lateral (select count(*)::int as total from public.group_members m
      where m.group_id = g.id and m.left_week is null) n on true
  where i.inviter is null
    or (i.inviter is distinct from auth.uid() and not private.blocked(i.inviter, auth.uid())
      and case when i.group_id is null then not private.is_pal(i.inviter) else not private.in_group(i.group_id) end);
$$;

create function private.enter_group(target uuid, week date) returns void
language plpgsql security definer set search_path = '' as $$
begin
  -- One at a time, so people joining at the same moment can't get past the limit.
  perform 1 from public.groups where id = target for update;
  if (select count(*) from public.group_members where group_id = target and left_week is null) >= 30 then
    raise exception 'This group is full';
  end if;
  delete from public.group_invites where group_id = target and person = auth.uid();
  insert into public.group_members (group_id, person, joined_week)
  values (target, auth.uid(), case when private.current_week(week) then week else date_trunc('week', now() at time zone 'utc')::date end)
  on conflict (group_id, person) do update set left_week = null;
end;
$$;

-- The week is optional, so a phone still running the older app keeps working. A group
-- link puts you in the group. Becoming pals stays a separate choice.
drop function public.join_with_invite(text, text);
create function public.join_with_invite(token text, name text, week date default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  used public.invites;
begin
  update public.invites i set uses = i.uses + 1, accepted_at = coalesce(i.accepted_at, now())
  where i.id = (select l.id from private.live_invite(token) l)
    and i.uses < case when i.inviter is null then 1 else 50 end
  returning i.* into used;
  if not found then
    raise exception 'This invite is no longer valid';
  end if;
  insert into public.profiles (id, username) values (auth.uid(), name);
  if used.group_id is not null then
    perform private.enter_group(used.group_id, week);
  elsif used.inviter is not null then
    insert into public.pals (a, b)
    values (least(used.inviter, auth.uid()), greatest(used.inviter, auth.uid()));
  end if;
end;
$$;
drop function public.accept_invite(text);
create function public.accept_invite(token text, week date default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  used public.invites;
begin
  -- Without a profile this would be a way around choosing a name.
  if not exists (select 1 from public.profiles where id = auth.uid()) then
    raise exception 'This invite is no longer valid';
  end if;
  update public.invites i set uses = i.uses + 1, accepted_at = coalesce(i.accepted_at, now())
  where i.id = (select l.id from private.live_invite(token) l) and i.uses < 50
    and i.inviter <> auth.uid() and not private.blocked(i.inviter, auth.uid())
    and case when i.group_id is null then not private.is_pal(i.inviter) else not private.in_group(i.group_id) end
  returning i.* into used;
  if not found then
    raise exception 'This invite is no longer valid';
  end if;
  if used.group_id is not null then
    perform private.enter_group(used.group_id, week);
  else
    insert into public.pals (a, b)
    values (least(used.inviter, auth.uid()), greatest(used.inviter, auth.uid()))
    on conflict do nothing;
  end if;
end;
$$;

-- Messages stay until their author deletes them, or the account or the group goes.
create table public.group_messages (
  id bigint generated always as identity primary key,
  group_id uuid not null references public.groups on delete cascade,
  author uuid not null references public.profiles on delete cascade,
  text text not null check (char_length(btrim(text)) between 1 and 1000),
  created_at timestamptz not null default now()
);
create index on public.group_messages (group_id, id desc);
create index on public.group_messages (author, created_at);
alter table public.group_messages enable row level security;
revoke all on public.group_messages from public, anon, authenticated;
grant select, delete on public.group_messages to authenticated;
create function private.i_blocked(other uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.blocks b where b.person = auth.uid() and b.other = i_blocked.other);
$$;
create policy "members" on public.group_messages for select to authenticated
  using (private.in_group(group_id) and not private.i_blocked(author));
create policy "delete own" on public.group_messages for delete to authenticated using (author = auth.uid());

create function public.send_group_message(target uuid, message text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.in_group(target) then raise exception 'Not in this group'; end if;
  -- One at a time, so quick repeats can't slip past the limit.
  perform pg_advisory_xact_lock(hashtext(auth.uid()::text));
  if (select count(*) from public.group_messages m
      where m.author = auth.uid() and m.created_at > now() - interval '1 minute') >= 20 then
    raise exception 'Too fast' using errcode = 'P0002';
  end if;
  insert into public.group_messages (group_id, author, text) values (target, auth.uid(), btrim(message));
end;
$$;
-- The newest 50, or the 50 before a message, oldest first. Runs as the reader.
create function public.group_chat(target uuid, before bigint default null) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'author', m.author, 'text', m.text, 'at', m.created_at) order by m.id), '[]')
  from (
    select * from public.group_messages c
    where c.group_id = target and (before is null or c.id < before)
    order by c.id desc limit 50
  ) m;
$$;

-- Adds the admin, and the newest message from someone else, so the app can tell when there's
-- something to read.
create or replace function public.my_groups() returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'groups', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', g.id, 'name', g.name, 'prize', g.prize, 'description', g.description, 'color', g.color, 'photo', g.photo, 'fade', g.photo_fade,
        'admin', g.admin, 'membersEdit', g.members_edit,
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

revoke all on function private.enter_group(uuid, date), private.i_blocked(uuid) from public;
grant execute on function private.i_blocked(uuid) to authenticated;
revoke all on function public.peek_link(text) from public;
grant execute on function public.peek_link(text) to anon, authenticated;
revoke all on function public.create_group_link(uuid), public.join_with_invite(text, text, date),
  public.accept_invite(text, date), public.send_group_message(uuid, text), public.group_chat(uuid, bigint)
  from public, anon;
grant execute on function public.create_group_link(uuid), public.join_with_invite(text, text, date),
  public.accept_invite(text, date), public.send_group_message(uuid, text), public.group_chat(uuid, bigint)
  to authenticated;
