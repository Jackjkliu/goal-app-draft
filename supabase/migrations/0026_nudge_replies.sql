-- A reply remembers the first nudge it belongs with, so the two show up together. Replying
-- to a reply joins the same one. Older replies stay separate: what they answered wasn't saved.
alter table public.nudges add column thread uuid references public.nudges on delete cascade;
create index on public.nudges (thread);

-- What's being answered is optional, so a phone still running the older app keeps working.
drop function public.send_nudge(uuid, text, text, text);
create function public.send_nudge(pal uuid, message text, quote text, photo text default null, answering uuid default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  made uuid;
  first uuid;
begin
  if not private.is_pal(pal) then raise exception 'Not a pal'; end if;
  if btrim(message) = '' and btrim(quote) = '' and photo is null then raise exception 'Nothing to send'; end if;
  if answering is not null then
    -- Only something between the two of you.
    select coalesce(n.thread, n.id) into first from public.nudges n
    where n.id = answering and ((n.sender = auth.uid() and n.recipient = pal) or (n.sender = pal and n.recipient = auth.uid()));
    if first is null then raise exception 'Not allowed'; end if;
  end if;
  -- One at a time, so quick repeats can't slip past the limit.
  perform pg_advisory_xact_lock(hashtext(auth.uid()::text));
  if (select count(*) from public.nudges n where n.sender = auth.uid() and n.recipient = pal
      and n.created_at > now() - interval '1 day') >= 5 then
    raise exception 'Daily limit' using errcode = 'P0002';
  end if;
  insert into public.nudges (sender, recipient, message, quote, photo, thread)
  values (auth.uid(), pal, btrim(send_nudge.message), btrim(send_nudge.quote), send_nudge.photo, first) returning id into made;
  perform private.notify(pal, auth.uid(), 'nudge', null, null, made);
  return made;
end;
$$;

-- How many more you can send this pal, and when the next one opens up if that's none.
create function public.nudges_left(pal uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('left', greatest(0, 5 - count(*)),
    'next', case when count(*) >= 5 then min(n.created_at) + interval '1 day' end)
  from public.nudges n
  where n.sender = auth.uid() and n.recipient = nudges_left.pal and n.created_at > now() - interval '1 day';
$$;
-- The latest nudges between you and a pal, each with all of its replies. Newest first.
create function public.nudge_history(pal uuid, many int) returns jsonb
language sql stable set search_path = '' as $$
  with ours as (
    select n.id, n.thread, n.sender, n.message, n.quote, n.photo, n.created_at, coalesce(n.thread, n.id) as card
    from public.nudges n
    where (n.sender = auth.uid() and n.recipient = nudge_history.pal)
      or (n.sender = nudge_history.pal and n.recipient = auth.uid())
  ), latest as (
    select card from ours group by card order by max(created_at) desc, card limit nudge_history.many
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', o.id, 'thread', o.thread, 'sender', o.sender,
    'message', o.message, 'quote', o.quote, 'photo', o.photo, 'at', o.created_at) order by o.created_at desc, o.id), '[]')
  from ours o join latest using (card);
$$;

create or replace function public.my_notices() returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(to_jsonb(latest) order by latest.id desc), '[]') from (
    select n.id, n.kind, n.actor, p.username as name, n.created_at as at, n.read,
      n.goal_id as goal, g.title, n.group_id as "group", r.name as "groupName", d.message, d.quote, d.photo, d.id as nudge, d.thread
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

revoke all on function public.send_nudge(uuid, text, text, text, uuid), public.nudges_left(uuid),
  public.nudge_history(uuid, int) from public, anon;
grant execute on function public.send_nudge(uuid, text, text, text, uuid), public.nudges_left(uuid),
  public.nudge_history(uuid, int) to authenticated;
