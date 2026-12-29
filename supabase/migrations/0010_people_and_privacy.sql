-- Asking someone from a group to be pals, blocking, reporting, reactions between pals,
-- and separate public and private streaks.
create table public.pal_requests (
  sender uuid not null references public.profiles on delete cascade,
  recipient uuid not null references public.profiles on delete cascade,
  created_at timestamptz not null default now(),
  -- Kept after a no, so the same person can't ask over and over.
  declined boolean not null default false,
  primary key (sender, recipient),
  check (sender <> recipient)
);
create index on public.pal_requests (recipient);
create table public.blocks (
  person uuid not null references public.profiles on delete cascade,
  other uuid not null references public.profiles on delete cascade,
  primary key (person, other),
  check (person <> other)
);
create index on public.blocks (other);
-- Read by whoever runs the app, in the Supabase dashboard. Nobody can read these in the app.
create table public.reports (
  id bigint generated always as identity primary key,
  reporter uuid references public.profiles on delete set null,
  about uuid references public.profiles on delete set null,
  reason text not null check (char_length(btrim(reason)) between 1 and 1000),
  created_at timestamptz not null default now()
);
create index on public.reports (reporter);
create index on public.reports (about);
alter table public.pal_requests enable row level security;
alter table public.blocks enable row level security;
alter table public.reports enable row level security;
revoke all on public.pal_requests, public.blocks, public.reports from public, anon, authenticated;

alter table public.notices drop constraint notices_kind_check;
alter table public.notices add constraint notices_kind_check
  check (kind in ('nudge', 'pal', 'pal_request', 'shared', 'check_in', 'group_invite', 'group_join'));

create function private.blocked(one uuid, two uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.blocks where (person = one and other = two) or (person = two and other = one));
$$;
-- Every way of becoming pals goes through here, including invite links.
create function private.check_new_pal() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if private.blocked(new.a, new.b) then raise exception 'This invite is no longer valid'; end if;
  delete from public.pal_requests where (sender = new.a and recipient = new.b) or (sender = new.b and recipient = new.a);
  delete from public.notices where kind = 'pal_request'
    and ((person = new.a and actor = new.b) or (person = new.b and actor = new.a));
  return new;
end;
$$;
create trigger check_new_pal before insert on public.pals for each row execute function private.check_new_pal();

create function public.ask_pal(other uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.shares_group(other) or other = auth.uid()
    or exists (select 1 from public.blocks b where b.person = auth.uid() and b.other = ask_pal.other) then
    raise exception 'Not allowed';
  end if;
  if private.is_pal(other) then return; end if;
  if exists (select 1 from public.pal_requests where sender = other and recipient = auth.uid()) then
    insert into public.pals (a, b) values (least(other, auth.uid()), greatest(other, auth.uid())) on conflict do nothing;
    return;
  end if;
  -- Someone who was blocked isn't told. Their request just never arrives.
  insert into public.pal_requests (sender, recipient, declined)
  values (auth.uid(), other, private.blocked(other, auth.uid())) on conflict do nothing;
  if found and not private.blocked(other, auth.uid()) then
    perform private.notify(other, auth.uid(), 'pal_request', null, null, null);
  end if;
end;
$$;
create function public.answer_pal_request(other uuid, yes boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if yes then
    if not exists (select 1 from public.pal_requests where sender = other and recipient = auth.uid() and not declined) then
      raise exception 'This request is no longer open';
    end if;
    insert into public.pals (a, b) values (least(other, auth.uid()), greatest(other, auth.uid())) on conflict do nothing;
  else
    update public.pal_requests set declined = true where sender = other and recipient = auth.uid();
    delete from public.notices where person = auth.uid() and actor = other and kind = 'pal_request';
  end if;
end;
$$;

-- People you can already see, or who have asked to be your pal.
create function private.knows(other uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.is_pal(other) or private.shares_group(other)
    or exists (select 1 from public.pal_requests where sender = other and recipient = auth.uid());
$$;
create function public.block_person(other uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if other = auth.uid() or not private.knows(other) then raise exception 'Not allowed'; end if;
  insert into public.blocks (person, other) values (auth.uid(), block_person.other) on conflict do nothing;
  delete from public.pals where a = least(block_person.other, auth.uid()) and b = greatest(block_person.other, auth.uid());
  delete from public.pal_requests r
  where (r.sender = block_person.other and r.recipient = auth.uid()) or (r.sender = auth.uid() and r.recipient = block_person.other);
  delete from public.notices n where n.person = auth.uid() and n.actor = block_person.other;
end;
$$;
create function public.unblock_person(other uuid) returns void
language sql security definer set search_path = '' as $$
  delete from public.blocks b where b.person = auth.uid() and b.other = unblock_person.other;
$$;
create function public.report_person(about uuid, reason text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if about = auth.uid() or not private.knows(about) then raise exception 'Not allowed'; end if;
  perform pg_advisory_xact_lock(hashtext(auth.uid()::text));
  if (select count(*) from public.reports r where r.reporter = auth.uid() and r.created_at > now() - interval '1 day') >= 10 then
    raise exception 'Daily limit' using errcode = 'P0002';
  end if;
  insert into public.reports (reporter, about, reason)
  values (auth.uid(), report_person.about, btrim(report_person.reason));
end;
$$;
-- The caller's own requests and blocks. A no is never shown to the person who asked.
create function public.my_people() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'requests', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', p.username) order by r.created_at), '[]')
      from public.pal_requests r join public.profiles p on p.id = r.sender
      where r.recipient = auth.uid() and not r.declined),
    'asked', (select coalesce(jsonb_agg(r.recipient), '[]') from public.pal_requests r where r.sender = auth.uid()),
    'blocked', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', p.username) order by p.username), '[]')
      from public.blocks b join public.profiles p on p.id = b.other where b.person = auth.uid())
  );
$$;

-- Reactions on a goal shared straight with a pal. Groups keep their own.
create table public.entry_reactions (
  goal_id uuid not null,
  week_start date not null,
  person uuid not null references public.profiles on delete cascade,
  kind text not null check (kind in ('upvote', 'needs more proof')),
  primary key (goal_id, week_start, person),
  foreign key (goal_id, week_start) references public.entries (goal_id, week_start) on delete cascade
);
create index on public.entry_reactions (person);
alter table public.entry_reactions enable row level security;
revoke all on public.entry_reactions from public, anon, authenticated;
grant select on public.entry_reactions to authenticated;
-- Visible with the check-in itself: this lookup follows the reader's own access.
create policy "with the check-in" on public.entry_reactions for select to authenticated
  using (exists (select 1 from public.entries e where e.goal_id = entry_reactions.goal_id
    and e.week_start = entry_reactions.week_start));
create function public.react_to_check_in(goal uuid, week date, kind text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (
    select 1 from public.goal_shares s join public.entries e on e.goal_id = s.goal_id and e.week_start = week
    where s.goal_id = goal and s.pal = auth.uid() and private.pal_sees_entry(s.from_week, week)
  ) then
    raise exception 'Not allowed';
  end if;
  if react_to_check_in.kind is null then
    delete from public.entry_reactions r where r.goal_id = goal and r.week_start = week and r.person = auth.uid();
  else
    insert into public.entry_reactions (goal_id, week_start, person, kind)
    values (goal, week, auth.uid(), react_to_check_in.kind)
    on conflict on constraint entry_reactions_pkey do update set kind = excluded.kind;
  end if;
end;
$$;
-- Once a goal is no longer shared with someone, their reactions go too.
create function private.end_reactions() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.entry_reactions where goal_id = old.goal_id and person = old.pal;
  return old;
end;
$$;
create trigger end_reactions after delete on public.goal_shares for each row execute function private.end_reactions();

-- A deleted goal's weeks still count, toward the streak it belonged to when it went.
alter table public.active_weeks add column was_shared boolean not null default false,
  add column was_private boolean not null default false;
update public.active_weeks a set was_private = true where not exists (
  select 1 from public.entries e join public.goals g on g.id = e.goal_id
  where g.owner = a.person and e.week_start = a.week_start);
create function private.keep_streak_kind() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  seen boolean := exists (select 1 from public.goal_shares where goal_id = old.id)
    or exists (select 1 from public.group_members where goal_id = old.id and left_week is null);
begin
  -- When the whole account is going, its weeks go too.
  if not exists (select 1 from public.profiles where id = old.owner) then return old; end if;
  update public.active_weeks a set was_shared = a.was_shared or seen, was_private = a.was_private or not seen
  where a.person = old.owner
    and a.week_start in (select week_start from public.entries where goal_id = old.id);
  return old;
end;
$$;
create trigger keep_streak_kind before delete on public.goals for each row execute function private.keep_streak_kind();

revoke all on function private.blocked(uuid, uuid), private.check_new_pal(), private.knows(uuid),
  private.end_reactions(), private.keep_streak_kind() from public;
revoke all on function public.ask_pal(uuid), public.answer_pal_request(uuid, boolean), public.block_person(uuid),
  public.unblock_person(uuid), public.report_person(uuid, text), public.my_people(),
  public.react_to_check_in(uuid, date, text) from public, anon;
grant execute on function public.ask_pal(uuid), public.answer_pal_request(uuid, boolean), public.block_person(uuid),
  public.unblock_person(uuid), public.report_person(uuid, text), public.my_people(),
  public.react_to_check_in(uuid, date, text) to authenticated;
