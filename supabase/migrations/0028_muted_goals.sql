-- Other people's goals someone doesn't want updates about. Only they can see their own list,
-- so the goal's owner never finds out.
create table public.goal_mutes (
  person uuid not null default auth.uid() references public.profiles on delete cascade,
  goal_id uuid not null references public.goals on delete cascade,
  primary key (person, goal_id)
);
create index on public.goal_mutes (goal_id);
revoke all on public.goal_mutes from public, anon, authenticated;
grant select, delete, insert (goal_id) on public.goal_mutes to authenticated;
alter table public.goal_mutes enable row level security;
create policy "read own" on public.goal_mutes for select to authenticated using (person = auth.uid());
-- The goals table only answers with what this person may see.
create policy "mute what others share" on public.goal_mutes for insert to authenticated
  with check (person = auth.uid() and exists (select 1 from public.goals g where g.id = goal_id and g.owner <> auth.uid()));
create policy "unmute own" on public.goal_mutes for delete to authenticated using (person = auth.uid());

-- The same as before, except that a muted goal stays quiet.
create or replace function private.notify(who uuid, by_whom uuid, what text, grp uuid, goal uuid, nudge uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if who = by_whom then return; end if;
  if exists (select 1 from public.goal_mutes m where m.person = who and m.goal_id = goal) then return; end if;
  delete from public.notices n
  where nudge is null and n.person = who and n.actor = by_whom and n.kind = what
    and n.group_id is not distinct from grp and n.goal_id is not distinct from goal;
  insert into public.notices (person, actor, kind, group_id, goal_id, nudge_id)
  values (who, by_whom, what, grp, goal, nudge);
end;
$$;
