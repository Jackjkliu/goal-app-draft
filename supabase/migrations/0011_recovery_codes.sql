-- A code that lets someone back into their account on another phone. Only its hash is
-- kept, so nobody can read it here, and a new code replaces the old one.
create table public.recovery_codes (
  person uuid primary key references public.profiles on delete cascade,
  code_hash bytea not null unique,
  created_at timestamptz not null default now()
);
alter table public.recovery_codes enable row level security;
revoke all on public.recovery_codes from public, anon, authenticated;
-- Enough for the app to know whether you have one.
grant select (person, created_at) on public.recovery_codes to authenticated;
create policy "own" on public.recovery_codes for select to authenticated using (person = auth.uid());

-- 16 characters is 80 random bits, far too many to guess. No I, L, O or U, which are
-- easy to misread.
create function public.create_recovery_code() returns text
language plpgsql security definer set search_path = '' as $$
declare
  noise bytea := sha256(uuid_send(gen_random_uuid()) || uuid_send(gen_random_uuid()));
  code text;
begin
  select string_agg(substr('0123456789ABCDEFGHJKMNPQRSTVWXYZ', get_byte(noise, i) % 32 + 1, 1), '' order by i)
  into code from generate_series(0, 15) i;
  insert into public.recovery_codes (person, code_hash) values (auth.uid(), sha256(convert_to(code, 'UTF8')))
  on conflict (person) do update set code_hash = excluded.code_hash, created_at = now();
  return regexp_replace(code, '(.{4})(?=.)', '\1-', 'g');
end;
$$;
-- Only the recover function may ask whose code this is.
create function public.whose_recovery_code(code text) returns uuid
language sql stable security definer set search_path = '' as $$
  select person from public.recovery_codes where code_hash = sha256(convert_to(code, 'UTF8'));
$$;
revoke all on function public.create_recovery_code(), public.whose_recovery_code(text) from public, anon, authenticated;
grant execute on function public.create_recovery_code() to authenticated;
grant execute on function public.whose_recovery_code(text) to service_role;
