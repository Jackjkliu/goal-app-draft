-- What a group is about and how its card looks, shown to members and people invited to it.
alter table public.groups
  add column description text not null default '' check (char_length(description) <= 300),
  add column color text not null default 'moss' check (char_length(color) <= 20),
  add column photo text;
create index on public.groups (photo);

-- Runs as the reader, so a group's photo opens only for people who can see the group.
create or replace function private.photo_shown_to_me(file text) returns boolean
language sql stable set search_path = '' as $$
  select exists (select 1 from public.entries where photo = file)
    or exists (select 1 from public.goals where photo = file)
    or exists (select 1 from public.profiles where avatar = file or cover = file)
    or exists (select 1 from public.nudges where photo = file)
    or exists (select 1 from public.groups where photo = file);
$$;

-- The new details are optional, so a phone still running the older app keeps working.
drop function public.create_group(text, text, date);
create function public.create_group(name text, prize text, week date, description text default '',
  color text default 'moss', photo text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  made uuid;
begin
  if not private.current_week(week) then raise exception 'Not this week'; end if;
  if (select count(*) from public.group_members where person = auth.uid() and left_week is null) >= 20 then
    raise exception 'Too many groups';
  end if;
  -- Pointing at someone else's photo would let you open it, so that's refused.
  if not private.photo_of(create_group.photo, auth.uid()) then
    raise exception 'Not your photo' using errcode = '23514';
  end if;
  insert into public.groups (name, prize, description, color, photo)
  values (btrim(create_group.name), btrim(create_group.prize), btrim(create_group.description),
    create_group.color, create_group.photo)
  returning id into made;
  insert into public.group_members (group_id, person, joined_week) values (made, auth.uid(), week);
  return made;
end;
$$;
drop function public.edit_group(uuid, text, text);
-- Anything left out stays as it was. An empty photo removes it.
create function public.edit_group(target uuid, name text, prize text, description text default null,
  color text default null, photo text default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.in_group(target) then raise exception 'Not in this group'; end if;
  -- Any member can keep the photo another member added, but only add their own.
  if not private.photo_of(nullif(edit_group.photo, ''), auth.uid())
    and not exists (select 1 from public.groups g where g.id = target and g.photo = edit_group.photo) then
    raise exception 'Not your photo' using errcode = '23514';
  end if;
  update public.groups g set name = btrim(edit_group.name), prize = btrim(edit_group.prize),
    description = coalesce(btrim(edit_group.description), g.description),
    color = coalesce(edit_group.color, g.color), photo = nullif(coalesce(edit_group.photo, g.photo), '') where g.id = target;
end;
$$;
create or replace function public.my_groups() returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'groups', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', g.id, 'name', g.name, 'prize', g.prize, 'description', g.description, 'color', g.color, 'photo', g.photo,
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
      select coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'name', g.name, 'description', g.description, 'color', g.color, 'photo', g.photo, 'from', p.username,
        'members', private.member_count(g.id)) order by i.created_at), '[]')
      from public.group_invites i join public.groups g on g.id = i.group_id
        join public.profiles p on p.id = i.inviter
      where i.person = auth.uid())
  );
$$;

revoke all on function public.create_group(text, text, date, text, text, text),
  public.edit_group(uuid, text, text, text, text, text)
  from public, anon;
grant execute on function public.create_group(text, text, date, text, text, text),
  public.edit_group(uuid, text, text, text, text, text)
  to authenticated;
