-- An invite is the way in: no email. Joining uses the invite, saves the name and
-- makes the pair pals in one step, so one link can never let in two people.

-- An invite without an inviter lets in the first person, or someone who lost access.
-- Only the project owner can make one, from the Supabase dashboard.
alter table public.invites alter column inviter drop not null;

create function private.live_invite(token text) returns setof public.invites
language sql stable security definer set search_path = '' as $$
  select * from public.invites
  where token_hash = sha256(convert_to(token, 'UTF8'))
    and accepted_at is null and expires_at > now();
$$;
revoke all on function private.live_invite(text) from public;

create or replace function public.peek_invite(token text) returns text
language sql stable security definer set search_path = '' as $$
  select case when i.inviter is null then 'Goal app' else p.username end
  from private.live_invite(token) i left join public.profiles p on p.id = i.inviter
  where i.inviter is null or i.inviter is distinct from auth.uid();
$$;

create or replace function public.require_invite(event jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if exists (select from private.live_invite(event->'user'->'user_metadata'->>'invite')) then
    return '{}'::jsonb;
  end if;
  return jsonb_build_object('error',
    jsonb_build_object('http_code', 403, 'message', 'An invite is needed to join'));
end;
$$;
drop function private.open_invite(text);

create function public.join_with_invite(token text, name text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  sender uuid;
begin
  update public.invites set accepted_at = now()
  where token_hash = sha256(convert_to(token, 'UTF8'))
    and accepted_at is null and expires_at > now()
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
revoke all on function public.join_with_invite(text, text) from public, anon;
grant execute on function public.join_with_invite(text, text) to authenticated;

-- Everything else hangs off a profile, so this makes the invite the only way in.
drop policy "create own" on public.profiles;
revoke insert on public.profiles from authenticated;
