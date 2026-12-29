-- Whoever starts a group is its admin, and decides whether other members can edit its details.
alter table public.groups add column admin uuid references public.profiles on delete set null,
  add column members_edit boolean not null default true;
create index on public.groups (admin);

alter table public.group_members add column joined_at timestamptz not null default now();
create function private.note_return() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.joined_at := now();
  return new;
end;
$$;
create trigger note_return before update on public.group_members for each row
  when (old.left_week is not null and new.left_week is null) execute function private.note_return();

-- A group always has an admin: the first member, or whoever has been in longest once the
-- admin is gone.
create function private.keep_admin() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  target uuid := coalesce(new.group_id, old.group_id);
begin
  update public.groups g set admin = (
    select m.person from public.group_members m where m.group_id = target and m.left_week is null
    order by m.joined_week, m.joined_at, m.person limit 1)
  where g.id = target and not exists (select 1 from public.group_members m
    where m.group_id = target and m.person = g.admin and m.left_week is null);
  return null;
end;
$$;
create trigger keep_admin after insert or delete or update of left_week on public.group_members
  for each row execute function private.keep_admin();
-- For groups that already exist. Joining an existing group leaves a notice, so the one
-- without a notice started it.
update public.groups g set admin = (
  select m.person from public.group_members m where m.group_id = g.id and m.left_week is null
  order by exists (select 1 from public.notices n where n.group_id = g.id and n.kind = 'group_join' and n.actor = m.person),
    m.joined_week, m.person limit 1);

-- The switch is optional, so a phone still running the older app keeps working.
drop function public.create_group(text, text, date, text, text, text, boolean);
create function public.create_group(name text, prize text, week date, description text default '',
  color text default 'moss', photo text default null, fade boolean default true, members_edit boolean default true) returns uuid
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
  insert into public.groups (name, prize, description, color, photo, photo_fade, members_edit)
  values (btrim(create_group.name), btrim(create_group.prize), btrim(create_group.description),
    create_group.color, create_group.photo, create_group.fade, create_group.members_edit)
  returning id into made;
  insert into public.group_members (group_id, person, joined_week) values (made, auth.uid(), week);
  return made;
end;
$$;
create or replace function public.edit_group(target uuid, name text, prize text, description text default null,
  color text default null, photo text default null, fade boolean default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.in_group(target) then raise exception 'Not in this group'; end if;
  if not exists (select 1 from public.groups g where g.id = target and (g.members_edit or g.admin = auth.uid())) then
    raise exception 'Not allowed';
  end if;
  -- Any member can keep the photo another member added, but only add their own.
  if not private.photo_of(nullif(edit_group.photo, ''), auth.uid())
    and not exists (select 1 from public.groups g where g.id = target and g.photo = edit_group.photo) then
    raise exception 'Not your photo' using errcode = '23514';
  end if;
  update public.groups g set name = btrim(edit_group.name), prize = btrim(edit_group.prize),
    description = coalesce(btrim(edit_group.description), g.description),
    color = coalesce(edit_group.color, g.color), photo = nullif(coalesce(edit_group.photo, g.photo), ''),
    photo_fade = coalesce(edit_group.fade, g.photo_fade) where g.id = target;
end;
$$;
create function public.let_members_edit(target uuid, yes boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.groups g set members_edit = yes
  where g.id = target and g.admin = auth.uid() and private.in_group(target);
  if not found then raise exception 'Not allowed'; end if;
end;
$$;

revoke all on function private.note_return(), private.keep_admin() from public;
revoke all on function public.create_group(text, text, date, text, text, text, boolean, boolean),
  public.let_members_edit(uuid, boolean) from public, anon;
grant execute on function public.create_group(text, text, date, text, text, text, boolean, boolean),
  public.let_members_edit(uuid, boolean) to authenticated;
