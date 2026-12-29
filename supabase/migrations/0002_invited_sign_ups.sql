-- Only people holding a live invite can create an account.

create function private.open_invite(token text) returns uuid
language sql stable security definer set search_path = '' as $$
  select inviter from public.invites
  where token_hash = sha256(convert_to(token, 'UTF8'))
    and accepted_at is null and expires_at > now();
$$;
revoke all on function private.open_invite(text) from public;

-- Shows who sent a link, before sign-in. Needs the secret and returns only a name.
create function public.peek_invite(token text) returns text
language sql stable security definer set search_path = '' as $$
  select username from public.profiles
  where id = private.open_invite(token) and id is distinct from auth.uid();
$$;
revoke all on function public.peek_invite(text) from public;
grant execute on function public.peek_invite(text) to anon, authenticated;

-- Supabase calls this before creating a user, once it's selected as the
-- "before user created" hook in the project's Auth settings.
create function public.require_invite(event jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if private.open_invite(event->'user'->'user_metadata'->>'invite') is not null then
    return '{}'::jsonb;
  end if;
  return jsonb_build_object('error',
    jsonb_build_object('http_code', 403, 'message', 'An invite is needed to join'));
end;
$$;
revoke all on function public.require_invite(jsonb) from public, anon, authenticated;
grant execute on function public.require_invite(jsonb) to supabase_auth_admin;
