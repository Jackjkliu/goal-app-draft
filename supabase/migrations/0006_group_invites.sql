-- A friend's link now works for a whole group chat: up to 50 people within 7 days.
-- Links already sent start working again too. A starter invite still lets in one person.
alter table public.invites add column uses int not null default 0;
update public.invites set uses = 1 where accepted_at is not null;

create or replace function private.live_invite(token text) returns setof public.invites
language sql stable security definer set search_path = '' as $$
  select * from public.invites
  where token_hash = sha256(convert_to(token, 'UTF8'))
    and expires_at > now()
    and uses < case when inviter is null then 1 else 50 end;
$$;

-- Pals who tap the link again just open the app.
create or replace function public.peek_invite(token text) returns text
language sql stable security definer set search_path = '' as $$
  select case when i.inviter is null then 'Goal app' else p.username end
  from private.live_invite(token) i left join public.profiles p on p.id = i.inviter
  where i.inviter is null
    or (i.inviter is distinct from auth.uid() and not private.is_pal(i.inviter));
$$;

-- The limit is checked in the same statement that counts the use, so people
-- joining at the same moment can't get past it. accepted_at is the first use.
create or replace function public.join_with_invite(token text, name text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  sender uuid;
begin
  update public.invites set uses = uses + 1, accepted_at = coalesce(accepted_at, now())
  where token_hash = sha256(convert_to(token, 'UTF8'))
    and expires_at > now()
    and uses < case when inviter is null then 1 else 50 end
  returning inviter into sender;
  if not found then
    raise exception 'This invite is no longer valid';
  end if;
  insert into public.profiles (id, username) values (auth.uid(), name);
  if sender is not null then
    insert into public.pals (a, b)
    values (least(sender, auth.uid()), greatest(sender, auth.uid()));
  end if;
end;
$$;

create or replace function public.accept_invite(token text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  sender uuid;
begin
  update public.invites set uses = uses + 1, accepted_at = coalesce(accepted_at, now())
  where token_hash = sha256(convert_to(token, 'UTF8'))
    and expires_at > now() and uses < 50
    and inviter <> auth.uid() and not private.is_pal(inviter)
  returning inviter into sender;
  if sender is null then
    raise exception 'This invite is no longer valid';
  end if;
  insert into public.pals (a, b)
  values (least(sender, auth.uid()), greatest(sender, auth.uid()))
  on conflict do nothing;
end;
$$;
