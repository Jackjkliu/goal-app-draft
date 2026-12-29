-- The weeks someone checked in, and nothing about what they wrote. Kept apart from
-- entries so deleting a goal puts a streak at risk instead of ending it on the spot.
create table public.active_weeks (
  person uuid not null references public.profiles on delete cascade,
  week_start date not null check (extract(isodow from week_start) = 1),
  primary key (person, week_start)
);
alter table public.active_weeks enable row level security;
revoke all on public.active_weeks from public, anon, authenticated;
grant select on public.active_weeks to authenticated;
create policy "read own" on public.active_weeks for select to authenticated
  using (person = auth.uid());

insert into public.active_weeks (person, week_start)
select distinct g.owner, e.week_start
from public.entries e join public.goals g on g.id = e.goal_id;

-- Only checking in adds a week. Nobody can write to the table directly.
create function private.note_active_week() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.active_weeks (person, week_start)
  select owner, new.week_start from public.goals where id = new.goal_id
  on conflict do nothing;
  return new;
end;
$$;
revoke all on function private.note_active_week() from public;
create trigger note_active_week after insert on public.entries
  for each row execute function private.note_active_week();

-- Removes the caller's sign-in. Their name, goals, check-ins, shares, pals, invites
-- and weeks all belong to it, so they go too.
create function public.delete_account() returns void
language sql security definer set search_path = '' as $$
  delete from auth.users where id = auth.uid();
$$;
revoke all on function public.delete_account() from public, anon;
grant execute on function public.delete_account() to authenticated;
