-- Nudges go between pals. Notices are the list behind the bell: they say who did
-- what, and hold no text of their own.
create table public.nudges (
  id uuid primary key default gen_random_uuid(),
  sender uuid not null references public.profiles on delete cascade,
  recipient uuid not null references public.profiles on delete cascade,
  message text not null default '' check (char_length(message) <= 140),
  quote text not null default '' check (char_length(quote) <= 140),
  created_at timestamptz not null default now(),
  check (sender <> recipient)
);
create index on public.nudges (recipient);
create index on public.nudges (sender, recipient, created_at);
create table public.notices (
  id bigint generated always as identity primary key,
  person uuid not null references public.profiles on delete cascade,
  actor uuid not null references public.profiles on delete cascade,
  kind text not null check (kind in ('nudge', 'pal', 'shared', 'check_in', 'group_invite', 'group_join')),
  group_id uuid references public.groups on delete cascade,
  goal_id uuid references public.goals on delete cascade,
  nudge_id uuid references public.nudges on delete cascade,
  created_at timestamptz not null default now(),
  read boolean not null default false
);
create index on public.notices (person, id desc);
create index on public.notices (actor);
create index on public.notices (group_id);
create index on public.notices (goal_id);
create index on public.notices (nudge_id);

-- A repeat replaces the earlier notice, so the list can't be flooded.
create function private.notify(who uuid, by_whom uuid, what text, grp uuid, goal uuid, nudge uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if who = by_whom then return; end if;
  delete from public.notices n
  where nudge is null and n.person = who and n.actor = by_whom and n.kind = what
    and n.group_id is not distinct from grp and n.goal_id is not distinct from goal;
  insert into public.notices (person, actor, kind, group_id, goal_id, nudge_id)
  values (who, by_whom, what, grp, goal, nudge);
end;
$$;
create function private.tell_pal() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- The person who tapped the link already knows.
  if auth.uid() in (new.a, new.b) then
    perform private.notify(case when auth.uid() = new.a then new.b else new.a end, auth.uid(), 'pal', null, null, null);
  end if;
  return new;
end;
$$;
create trigger tell_pal after insert on public.pals for each row execute function private.tell_pal();
create function private.tell_shared() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.notify(new.pal, g.owner, 'shared', null, g.id, null) from public.goals g where g.id = new.goal_id;
  return new;
end;
$$;
create trigger tell_shared after insert on public.goal_shares for each row execute function private.tell_shared();
create function private.tell_check_in() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if private.current_week(new.week_start) then
    perform private.notify(seen.person, g.owner, 'check_in', null, g.id, null)
    from public.goals g, lateral (
      select pal as person from public.goal_shares where goal_id = g.id and from_week <= new.week_start
      union
      select them.person from public.group_members mine join public.group_members them using (group_id)
      where mine.goal_id = g.id and mine.left_week is null and them.left_week is null
        and mine.from_week <= new.week_start
    ) seen
    where g.id = new.goal_id;
  end if;
  return new;
end;
$$;
create trigger tell_check_in after insert on public.entries for each row execute function private.tell_check_in();
create function private.tell_group_invite() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.notify(new.person, new.inviter, 'group_invite', new.group_id, null, null);
  return new;
end;
$$;
create trigger tell_group_invite after insert on public.group_invites
  for each row execute function private.tell_group_invite();
create function private.tell_group_join() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.left_week is null then
    perform private.notify(m.person, new.person, 'group_join', new.group_id, null, null)
    from public.group_members m where m.group_id = new.group_id and m.left_week is null;
  end if;
  return new;
end;
$$;
create trigger tell_group_join after insert or update of left_week on public.group_members
  for each row execute function private.tell_group_join();

-- Removing a pal also ends contact.
create function private.end_contact() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.nudges
  where (sender = old.a and recipient = old.b) or (sender = old.b and recipient = old.a);
  delete from public.notices
  where (person = old.a and actor = old.b) or (person = old.b and actor = old.a);
  delete from public.group_invites
  where (person = old.a and inviter = old.b) or (person = old.b and inviter = old.a);
  return old;
end;
$$;
create trigger end_contact after delete on public.pals for each row execute function private.end_contact();

create function public.send_nudge(pal uuid, message text, quote text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  made uuid;
begin
  if not private.is_pal(pal) then raise exception 'Not a pal'; end if;
  if btrim(message) = '' and btrim(quote) = '' then raise exception 'Nothing to send'; end if;
  -- One at a time, so quick repeats can't slip past the limit.
  perform pg_advisory_xact_lock(hashtext(auth.uid()::text));
  if (select count(*) from public.nudges n where n.sender = auth.uid() and n.recipient = pal
      and n.created_at > now() - interval '1 day') >= 5 then
    raise exception 'Daily limit' using errcode = 'P0002';
  end if;
  insert into public.nudges (sender, recipient, message, quote)
  values (auth.uid(), pal, btrim(send_nudge.message), btrim(send_nudge.quote)) returning id into made;
  perform private.notify(pal, auth.uid(), 'nudge', null, null, made);
  return made;
end;
$$;

revoke all on public.nudges, public.notices from public, anon, authenticated;
grant select on public.nudges to authenticated;
grant select, update (read) on public.notices to authenticated;
alter table public.nudges enable row level security;
alter table public.notices enable row level security;
create policy "sent or received" on public.nudges for select to authenticated
  using (auth.uid() in (sender, recipient));
create policy "own" on public.notices for select to authenticated using (person = auth.uid());
create policy "mark own" on public.notices for update to authenticated
  using (person = auth.uid()) with check (person = auth.uid());

-- Leaves out anything the reader can no longer see, such as a goal that was unshared.
create function public.my_notices() returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(to_jsonb(latest) order by latest.id desc), '[]') from (
    select n.id, n.kind, n.actor, p.username as name, n.created_at as at, n.read,
      n.goal_id as goal, g.title, n.group_id as "group", r.name as "groupName", d.message, d.quote
    from public.notices n
      join public.profiles p on p.id = n.actor
      left join public.goals g on g.id = n.goal_id
      left join public.groups r on r.id = n.group_id
      left join public.nudges d on d.id = n.nudge_id
    where n.person = auth.uid()
      and (n.goal_id is null or g.id is not null) and (n.group_id is null or r.id is not null)
    order by n.id desc limit 50
  ) latest;
$$;
revoke all on function private.notify(uuid, uuid, text, uuid, uuid, uuid), private.tell_pal(), private.tell_shared(),
  private.tell_check_in(), private.tell_group_invite(), private.tell_group_join(), private.end_contact() from public;
revoke all on function public.send_nudge(uuid, text, text), public.my_notices() from public, anon;
grant execute on function public.send_nudge(uuid, text, text), public.my_notices() to authenticated;
