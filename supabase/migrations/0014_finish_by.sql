-- An optional day someone wants to reach a goal by. Nothing happens on its own when it
-- passes: the goal carries on until its owner changes or deletes it.
alter table public.goals add column finish_by date;
grant insert (finish_by), update (finish_by) on public.goals to authenticated;
