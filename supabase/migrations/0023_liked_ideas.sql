-- The goal's creator can like a suggestion. It's kept apart from friends backing each other's ideas.
alter table public.goal_ideas add column liked boolean not null default false;
create function public.like_idea(idea uuid, yes boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.goal_ideas i set liked = yes where i.id = idea and private.owns_goal(i.goal_id);
  if not found then raise exception 'Not allowed'; end if;
end;
$$;
revoke all on function public.like_idea(uuid, boolean) from public, anon;
grant execute on function public.like_idea(uuid, boolean) to authenticated;
