-- Photos are private files named owner/random.jpg. A row points at its photo, and
-- whoever may read the row may open the file. Unsharing closes both.
create function private.photo_of(photo text, who uuid) returns boolean
language sql immutable set search_path = '' as $$
  select photo is null or photo ~ ('^' || who || '/[0-9a-f-]{36}\.jpg$');
$$;
grant execute on function private.photo_of(text, uuid) to authenticated;

alter table public.profiles add column avatar text check (private.photo_of(avatar, id)),
  add column cover text check (private.photo_of(cover, id));
alter table public.goals add column photo text check (private.photo_of(photo, owner));
alter table public.nudges add column photo text check (private.photo_of(photo, sender));
alter table public.entries add column photo text;
grant update (avatar, cover) on public.profiles to authenticated;
-- The full photos behind a cropped picture and background, with where they were cropped.
-- Only the owner can read this, so pals never get more than the crop.
create table public.photo_edits (
  owner uuid primary key references public.profiles (id) on delete cascade,
  edits jsonb not null check (length(edits::text) < 2000)
);
alter table public.photo_edits enable row level security;
revoke all on public.photo_edits from anon, authenticated;
grant select, insert, update on public.photo_edits to authenticated;
create policy "own photo edits" on public.photo_edits for all to authenticated
  using (owner = auth.uid()) with check (owner = auth.uid());
-- Both or neither, so a picture never loses its original halfway. Runs as the caller.
create function public.save_profile(name text, avatar text, cover text, edits jsonb) returns void
language plpgsql set search_path = '' as $$
begin
  update public.profiles p
    set username = save_profile.name, avatar = save_profile.avatar, cover = save_profile.cover
    where p.id = auth.uid();
  insert into public.photo_edits as e (owner, edits) values (auth.uid(), save_profile.edits)
    on conflict (owner) do update set edits = excluded.edits;
end;
$$;
revoke all on function public.save_profile(text, text, text, jsonb) from public, anon;
grant execute on function public.save_profile(text, text, text, jsonb) to authenticated;
grant insert (photo), update (photo) on public.goals to authenticated;
grant insert (photo), update (photo) on public.entries to authenticated;
create index on public.profiles (avatar);
create index on public.profiles (cover);
create index on public.goals (photo);
create index on public.entries (photo);
create index on public.nudges (photo);

-- Pointing at someone else's photo would let you open it, so that's refused.
create function private.own_entry_photo() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not private.photo_of(new.photo, (select owner from public.goals where id = new.goal_id)) then
    raise exception 'Not your photo' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function private.own_entry_photo() from public;
create trigger own_entry_photo before insert or update on public.entries
  for each row execute function private.own_entry_photo();

drop function public.send_nudge(uuid, text, text);
create function public.send_nudge(pal uuid, message text, quote text, photo text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  made uuid;
begin
  if not private.is_pal(pal) then raise exception 'Not a pal'; end if;
  if btrim(message) = '' and btrim(quote) = '' and photo is null then raise exception 'Nothing to send'; end if;
  -- One at a time, so quick repeats can't slip past the limit.
  perform pg_advisory_xact_lock(hashtext(auth.uid()::text));
  if (select count(*) from public.nudges n where n.sender = auth.uid() and n.recipient = pal
      and n.created_at > now() - interval '1 day') >= 5 then
    raise exception 'Daily limit' using errcode = 'P0002';
  end if;
  insert into public.nudges (sender, recipient, message, quote, photo)
  values (auth.uid(), pal, btrim(send_nudge.message), btrim(send_nudge.quote), send_nudge.photo) returning id into made;
  perform private.notify(pal, auth.uid(), 'nudge', null, null, made);
  return made;
end;
$$;
revoke all on function public.send_nudge(uuid, text, text, text) from public, anon;
grant execute on function public.send_nudge(uuid, text, text, text) to authenticated;

create or replace function public.my_notices() returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(to_jsonb(latest) order by latest.id desc), '[]') from (
    select n.id, n.kind, n.actor, p.username as name, n.created_at as at, n.read,
      n.goal_id as goal, g.title, n.group_id as "group", r.name as "groupName", d.message, d.quote, d.photo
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

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('photos', 'photos', false, 3000000, array['image/jpeg']);
-- Runs as the reader, so each lookup only finds rows they may already read.
create function private.photo_shown_to_me(file text) returns boolean
language sql stable set search_path = '' as $$
  select exists (select 1 from public.entries where photo = file)
    or exists (select 1 from public.goals where photo = file)
    or exists (select 1 from public.profiles where avatar = file or cover = file)
    or exists (select 1 from public.nudges where photo = file);
$$;
revoke all on function private.photo_shown_to_me(text) from public;
grant execute on function private.photo_shown_to_me(text) to authenticated;
create policy "add own photos" on storage.objects for insert to authenticated
  with check (bucket_id = 'photos' and private.photo_of(name, auth.uid()));
create policy "delete own photos" on storage.objects for delete to authenticated
  using (bucket_id = 'photos' and private.photo_of(name, auth.uid()));
create policy "see own and shared photos" on storage.objects for select to authenticated
  using (bucket_id = 'photos' and (private.photo_of(name, auth.uid()) or private.photo_shown_to_me(name)));
