-- First shared slice: invite a pal, share one goal, check in, unshare.
-- The database enforces access. The app's own filters are only for display.

create schema private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  username text not null check (char_length(btrim(username)) between 1 and 40)
);

-- One row per pair, smaller id first, so a pair can't be stored twice.
create table public.pals (
  a uuid not null references public.profiles on delete cascade,
  b uuid not null references public.profiles on delete cascade,
  primary key (a, b),
  check (a < b)
);
create index on public.pals (b);

-- Only a hash is kept, so reading this table never reveals a usable link.
create table public.invites (
  id uuid primary key default gen_random_uuid(),
  inviter uuid not null references public.profiles on delete cascade,
  token_hash bytea not null unique,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '7 days',
  accepted_at timestamptz
);
create index on public.invites (inviter);

create table public.goals (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null default auth.uid() references public.profiles on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 300),
  target text not null default '' check (char_length(target) <= 1000),
  color text not null default 'moss'
);
create index on public.goals (owner);

create table public.goal_shares (
  goal_id uuid not null references public.goals on delete cascade,
  pal uuid not null references public.profiles on delete cascade,
  shared_at timestamptz not null default now(),
  primary key (goal_id, pal)
);
create index on public.goal_shares (pal);

-- Weeks are real dates here (the Monday), not the preview's "weeks ago".
create table public.entries (
  id uuid primary key default gen_random_uuid(),
  goal_id uuid not null references public.goals on delete cascade,
  week_start date not null check (extract(isodow from week_start) = 1),
  text text not null default '' check (char_length(text) <= 5000),
  met boolean not null,
  next text not null default '' check (char_length(next) <= 1000),
  created_at timestamptz not null default now(),
  unique (goal_id, week_start)
);

-- These helpers skip row security, so policies can consult each other's tables
-- without looping. Each one answers only about the signed-in person.
create function private.is_pal(other uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.pals
    where a = least(other, auth.uid()) and b = greatest(other, auth.uid())
  );
$$;

create function private.owns_goal(goal uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.goals where id = goal and owner = auth.uid());
$$;

create function private.shared_with_me(goal uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.goal_shares where goal_id = goal and pal = auth.uid());
$$;

-- Which check-ins does a pal see on a goal already shared with them?
-- Runs only for that pal. Returning false hides every check-in from them.
create function private.pal_sees_entry(shared_at timestamptz, week_start date, created_at timestamptz)
returns boolean language sql stable set search_path = '' as $$
  -- Everything from the week of sharing onward. Earlier weeks stay private.
  select week_start >= date_trunc('week', shared_at)::date;
$$;

create function private.can_read_entry(goal uuid, week date, created timestamptz) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.goal_shares s
    where s.goal_id = goal and s.pal = auth.uid()
      and private.pal_sees_entry(s.shared_at, week, created)
  );
$$;

revoke all on all functions in schema private from public;
grant execute on function
  private.is_pal(uuid), private.owns_goal(uuid), private.shared_with_me(uuid),
  private.can_read_entry(uuid, date, timestamptz)
to authenticated;

-- Supabase grants broad table access by default. Start from nothing instead.
-- Server-set columns such as shared_at are left out so clients can't forge them.
revoke all on public.profiles, public.pals, public.invites, public.goals,
  public.goal_shares, public.entries from public, anon, authenticated;
grant select, insert, update (username) on public.profiles to authenticated;
grant select, delete on public.pals to authenticated;
grant select (id, inviter, created_at, expires_at, accepted_at), delete on public.invites to authenticated;
grant select, delete, insert (id, title, target, color), update (title, target, color)
  on public.goals to authenticated;
grant select, delete, insert (goal_id, pal) on public.goal_shares to authenticated;
grant select, delete, insert (id, goal_id, week_start, text, met, next), update (text, met, next)
  on public.entries to authenticated;

alter table public.profiles enable row level security;
alter table public.pals enable row level security;
alter table public.invites enable row level security;
alter table public.goals enable row level security;
alter table public.goal_shares enable row level security;
alter table public.entries enable row level security;

create policy "read own and pals" on public.profiles for select to authenticated
  using (id = auth.uid() or private.is_pal(id));
create policy "create own" on public.profiles for insert to authenticated
  with check (id = auth.uid());
create policy "edit own" on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

create policy "see own pals" on public.pals for select to authenticated
  using (auth.uid() in (a, b));
create policy "remove own pals" on public.pals for delete to authenticated
  using (auth.uid() in (a, b));

create policy "see own invites" on public.invites for select to authenticated
  using (inviter = auth.uid());
create policy "revoke own invites" on public.invites for delete to authenticated
  using (inviter = auth.uid());

create policy "read own and shared" on public.goals for select to authenticated
  using (owner = auth.uid() or private.shared_with_me(id));
create policy "create own" on public.goals for insert to authenticated
  with check (owner = auth.uid());
create policy "edit own" on public.goals for update to authenticated
  using (owner = auth.uid()) with check (owner = auth.uid());
create policy "delete own" on public.goals for delete to authenticated
  using (owner = auth.uid());

create policy "see shares involving me" on public.goal_shares for select to authenticated
  using (pal = auth.uid() or private.owns_goal(goal_id));
create policy "share own goal with a pal" on public.goal_shares for insert to authenticated
  with check (private.owns_goal(goal_id) and private.is_pal(pal));
create policy "unshare or leave" on public.goal_shares for delete to authenticated
  using (pal = auth.uid() or private.owns_goal(goal_id));

create policy "read own and allowed" on public.entries for select to authenticated
  using (private.owns_goal(goal_id) or private.can_read_entry(goal_id, week_start, created_at));
create policy "check in on own goal" on public.entries for insert to authenticated
  with check (private.owns_goal(goal_id));
create policy "edit own" on public.entries for update to authenticated
  using (private.owns_goal(goal_id)) with check (private.owns_goal(goal_id));
create policy "delete own" on public.entries for delete to authenticated
  using (private.owns_goal(goal_id));

-- Removing a pal also ends every share between the two people.
create function private.end_shares() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.goal_shares s using public.goals g
  where g.id = s.goal_id
    and ((g.owner = old.a and s.pal = old.b) or (g.owner = old.b and s.pal = old.a));
  return old;
end;
$$;
revoke all on function private.end_shares() from public;
create trigger end_shares after delete on public.pals
  for each row execute function private.end_shares();

-- Returns the secret for the link. It can't be read again afterwards.
create function public.create_invite() returns text
language plpgsql security definer set search_path = '' as $$
declare
  token text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  insert into public.invites (inviter, token_hash)
  values (auth.uid(), sha256(convert_to(token, 'UTF8')));
  return token;
end;
$$;

-- Works once. Every failure gives the same message, so guesses learn nothing.
create function public.accept_invite(token text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  sender uuid;
begin
  update public.invites set accepted_at = now()
  where token_hash = sha256(convert_to(token, 'UTF8'))
    and accepted_at is null and expires_at > now() and inviter <> auth.uid()
  returning inviter into sender;
  if sender is null then
    raise exception 'This invite is no longer valid';
  end if;
  insert into public.pals (a, b)
  values (least(sender, auth.uid()), greatest(sender, auth.uid()))
  on conflict do nothing;
end;
$$;

revoke all on function public.create_invite(), public.accept_invite(text) from public, anon;
grant execute on function public.create_invite(), public.accept_invite(text) to authenticated;
