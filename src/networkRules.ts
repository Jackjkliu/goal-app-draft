import type { Draft, Goal, Group, Post } from './data';
import { mayVote, nextPalStreak, type Reaction } from './rules.ts';

export function feed(group: Group, posts: Post[], cards: Goal[]) {
  const goal = cards.find((card) => card.groups.includes(group.id));
  const mine: Post[] =
    goal?.entries.map(({ week, text, met, image }) => ({
      owner: 'me',
      week,
      title: goal.title,
      text,
      met,
      image,
      responses: {},
    })) ?? [];
  return [
    ...mine,
    ...posts.filter((post) => post.owner !== 'me' && group.members.includes(post.owner)),
  ].sort((a, b) => a.week - b.week);
}

// Relative calendar weeks. Filter for group visibility before partitioning.
export function splitFeed(posts: Post[]) {
  return { recent: posts.filter((p) => p.week < 2), archive: posts.filter((p) => p.week >= 2) };
}

export function standings(group: Group) {
  return group.members
    .map((name, i) => {
      const [points, check, target, vote] = group.scores[i];
      return { name, points, segments: [check, target, vote] };
    })
    .sort((a, b) => b.points - a.points)
    .map((row, i) => ({ ...row, rank: i + 1 }));
}
export function nearby(group: Group) {
  const rows = standings(group);
  const index = rows.findIndex((row) => row.name === 'me');
  return rows.filter((_, i) => Math.abs(i - index) <= 1);
}
export function sharedWeeks(
  name: string,
  history: Draft['history'],
  cards: Goal[],
  friendChecked: boolean,
) {
  const mine = new Set(
    cards.filter((card) => card.pals.includes(name)).flatMap((card) => card.entries.map((e) => e.week)),
  );
  const past = history.reduce(
    (count, week) => nextPalStreak(count, mine.has(week.weeksAgo), week.checkedIn.includes(name)),
    0,
  );
  return mine.has(0) && friendChecked ? past + 1 : past;
}

export function reactTo(group: Group, post: Post, choice?: Reaction) {
  const responses = { ...post.responses };
  if (post.owner === 'me' || !group.members.includes(post.owner) || !group.members.includes('me'))
    return responses;
  if (choice) responses.me = choice;
  else delete responses.me;
  return responses;
}

export function candidates(group: Group, posts: Post[]) {
  return posts.filter((p) => p.week === 0 && mayVote(group.members, 'me', p.owner));
}

export function tally(group: Group, posts: Post[], choice?: string) {
  const ballots = { ...group.ballots };
  if (choice) ballots.me = choice;
  const votes = new Map<string, number>();
  for (const [voter, name] of Object.entries(ballots)) {
    if (mayVote(group.members, voter, name) && posts.some((p) => p.week === 0 && p.owner === name))
      votes.set(name, (votes.get(name) ?? 0) + 1);
  }
  const high = Math.max(0, ...votes.values());
  return { votes, leaders: [...votes.keys()].filter((name) => votes.get(name) === high) };
}
