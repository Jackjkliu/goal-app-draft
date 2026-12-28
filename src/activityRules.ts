import type { Draft, Goal, Group, Post } from './data';
import { privateGoal } from './goalRules.ts';

export type Update = { post: Post; group?: Group };
export function sharedUpdates(data: Draft): Update[] {
  const groups = data.groups.filter((g) => g.members.includes('me'));
  const shared = groups.flatMap((group) =>
    data.posts[group.id]
      .filter((p) => p.owner !== 'me' && group.members.includes(p.owner))
      .map((post) => ({ group, post })),
  );
  return [
    ...shared,
    ...data.direct.filter((p) => data.friends.includes(p.owner)).map((post) => ({ post })),
  ].sort((a, b) => a.post.week - b.post.week);
}
export function canAdd(data: Draft, name: string) {
  return (
    name !== 'me' &&
    !data.friends.includes(name) &&
    !data.pending.includes(name) &&
    data.groups.some((g) => g.members.includes('me') && g.members.includes(name))
  );
}
export function requestFriend(data: Draft, name: string) {
  return canAdd(data, name) ? { ...data, pending: [...data.pending, name] } : data;
}

export type Item = { id: string; week: number; priority: number; updated: number } & (
  { mine: Goal } | Update
);
export function activity(data: Draft, cards: Goal[]) {
  const items: Item[] = [];
  const seen = new Set<string>();
  for (const { group, post } of sharedUpdates(data)) {
    const id = JSON.stringify([post.owner, post.title]);
    if (seen.has(id)) continue;
    seen.add(id);
    const priority = data.pals.includes(post.owner) ? 3 : data.friends.includes(post.owner) ? 2 : 1;
    items.push({ id, post, group, priority, week: post.week, updated: 0 });
  }
  for (const mine of cards) {
    if (privateGoal(mine)) continue;
    items.push({
      id: mine.id,
      mine,
      priority: 4,
      week: mine.updated ? 0 : (mine.entries[0]?.week ?? 0),
      updated: mine.updated ?? 0,
    });
  }
  return items.sort((a, b) => a.week - b.week || b.updated - a.updated || b.priority - a.priority);
}
