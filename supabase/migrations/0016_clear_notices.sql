-- Empties someone's own notifications, up to the newest one they had on screen, so one
-- that arrives at the same moment isn't lost. Nudges they've turned off are kept.
create function public.clear_notices(newest bigint, keep_nudges boolean) returns void
language sql security definer set search_path = '' as $$
  delete from public.notices
  where person = auth.uid() and id <= newest and not (keep_nudges and kind = 'nudge');
$$;
revoke all on function public.clear_notices(bigint, boolean) from public, anon;
grant execute on function public.clear_notices(bigint, boolean) to authenticated;
