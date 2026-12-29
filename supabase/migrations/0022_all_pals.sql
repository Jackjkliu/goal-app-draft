-- "All pals" is remembered, so a goal shared that way also reaches pals added later.
alter table public.goals add column all_pals boolean not null default false;

create function private.share_with_new_pal() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- They see check-ins from the week you became pals, like any other share.
  insert into public.goal_shares (goal_id, pal, from_week)
  select g.id, case when g.owner = new.a then new.b else new.a end, date_trunc('week', now() at time zone 'utc')::date
  from public.goals g where g.owner in (new.a, new.b) and g.all_pals
  on conflict do nothing;
  return null;
end;
$$;
create trigger share_with_new_pal after insert on public.pals
  for each row execute function private.share_with_new_pal();

-- Turning it on shares with everyone you're pals with now. Turning it off only stops new
-- pals from being added.
create function public.share_with_all(goal uuid, yes boolean, week date) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.owns_goal(goal) or not private.current_week(week) then raise exception 'Not allowed'; end if;
  update public.goals g set all_pals = yes where g.id = share_with_all.goal;
  if yes then
    insert into public.goal_shares (goal_id, pal, from_week)
    select share_with_all.goal, case when p.a = auth.uid() then p.b else p.a end, week
    from public.pals p where auth.uid() in (p.a, p.b)
    on conflict do nothing;
  end if;
end;
$$;
revoke all on function private.share_with_new_pal() from public;
revoke all on function public.share_with_all(uuid, boolean, date) from public, anon;
grant execute on function public.share_with_all(uuid, boolean, date) to authenticated;
