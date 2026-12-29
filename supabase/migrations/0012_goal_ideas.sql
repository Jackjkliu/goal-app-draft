-- The owner can ask whoever sees a goal for ideas. They suggest small steps and back
-- each other's. Seeing an idea always follows from seeing the goal.
alter table public.goals add column ideas_open boolean not null default false;
grant insert (ideas_open), update (ideas_open) on public.goals to authenticated;
create table public.goal_ideas (
  id uuid primary key default gen_random_uuid(),
  goal_id uuid not null references public.goals on delete cascade,
  person uuid not null references public.profiles on delete cascade,
  text text not null check (char_length(btrim(text)) between 1 and 140),
  created_at timestamptz not null default now()
);
create index on public.goal_ideas (goal_id);
create index on public.goal_ideas (person);
create table public.idea_votes (
  idea_id uuid not null references public.goal_ideas on delete cascade,
  person uuid not null references public.profiles on delete cascade,
  primary key (idea_id, person)
);
create index on public.idea_votes (person);

alter table public.notices drop constraint notices_kind_check;
alter table public.notices add constraint notices_kind_check
  check (kind in ('nudge', 'pal', 'pal_request', 'shared', 'check_in', 'group_invite', 'group_join', 'idea'));

create function private.asks_me(goal uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.goals where id = goal and ideas_open and owner <> auth.uid())
    and private.shared_with_me(goal);
$$;
create function public.suggest_idea(goal uuid, words text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  asker uuid := (select owner from public.goals where id = goal);
begin
  if not private.asks_me(goal) or private.blocked(asker, auth.uid()) then raise exception 'Not allowed'; end if;
  perform pg_advisory_xact_lock(hashtext(auth.uid()::text));
  if (select count(*) from public.goal_ideas i where i.goal_id = goal and i.person = auth.uid()) >= 3 then
    raise exception 'Three at a time' using errcode = 'P0002';
  end if;
  insert into public.goal_ideas (goal_id, person, text) values (goal, auth.uid(), btrim(words));
  perform private.notify(asker, auth.uid(), 'idea', null, goal, null);
end;
$$;
create function public.back_idea(idea uuid, yes boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (
    select 1 from public.goal_ideas i where i.id = idea and i.person <> auth.uid() and private.asks_me(i.goal_id)
  ) then
    raise exception 'Not allowed';
  end if;
  if yes then
    insert into public.idea_votes (idea_id, person) values (idea, auth.uid()) on conflict do nothing;
  else
    delete from public.idea_votes v where v.idea_id = idea and v.person = auth.uid();
  end if;
end;
$$;

revoke all on public.goal_ideas, public.idea_votes from public, anon, authenticated;
grant select, delete on public.goal_ideas to authenticated;
grant select on public.idea_votes to authenticated;
alter table public.goal_ideas enable row level security;
alter table public.idea_votes enable row level security;
create policy "asked or own" on public.goal_ideas for select to authenticated
  using (person = auth.uid() or private.owns_goal(goal_id) or private.asks_me(goal_id));
create policy "remove own or on own goal" on public.goal_ideas for delete to authenticated
  using (person = auth.uid() or private.owns_goal(goal_id));
-- Follows the reader's own access to the idea.
create policy "with the idea" on public.idea_votes for select to authenticated
  using (exists (select 1 from public.goal_ideas i where i.id = idea_id));
revoke all on function private.asks_me(uuid) from public;
grant execute on function private.asks_me(uuid) to authenticated;
revoke all on function public.suggest_idea(uuid, text), public.back_idea(uuid, boolean) from public, anon;
grant execute on function public.suggest_idea(uuid, text), public.back_idea(uuid, boolean) to authenticated;
