import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getDraftData } from '../src/data.ts';
import { splitFeed } from '../src/networkRules.ts';
import {
  feed,
  nearby,
  standings,
  sharedWeeks,
  reactTo,
  candidates,
  tally,
} from '../src/networkRules.ts';
import { validated } from '../src/rules.ts';
const data = getDraftData();
test('only current and previous weeks appear in the feed, archived entries respect removal', () => {
  for (const group of data.groups) {
    const posts = feed(group, data.posts[group.id], data.goals);
    const { recent, archive } = splitFeed(posts);
    assert.deepEqual([...new Set(recent.map((p) => p.week))], [0, 1]);
    assert.deepEqual([...new Set(archive.map((p) => p.week))], [2, 3]);
    assert.deepEqual([...recent, ...archive], posts);
    assert.ok(archive.some((p) => p.owner === 'me'));
    const hidden = feed(
      group,
      data.posts[group.id],
      data.goals.map((g) => ({ ...g, groups: [] })),
    );
    assert.ok(!splitFeed(hidden).archive.some((p) => p.owner === 'me'));
  }
});
const [pair, six] = data.groups;
const posts = feed(six, data.posts.six, data.goals);
const mine = posts.find((p) => p.owner === 'me')!;
const other = posts.find((p) => p.owner === data.friends[1] && p.week === 0)!;

test('group scope filters private, pal-only and other-group goals, including history', () => {
  assert.deepEqual(
    posts.filter((p) => p.owner === 'me').map((p) => p.title),
    Array(3).fill(data.goals[1].title),
  );
  const before = standings(six);
  const removed = data.goals.map((g) => ({ ...g, groups: [] }));
  assert.ok(!feed(six, data.posts.six, removed).some((p) => p.owner === 'me'));
  assert.deepEqual(standings(six), before);
  assert.equal(new Set(posts.filter((p) => !p.week).map((p) => p.owner)).size, 4);
});
test('rank preview shows immediate neighbors only and sample bars match totals', () => {
  assert.deepEqual(
    nearby(six).map((r) => r.rank),
    [2, 3, 4],
  );
  assert.equal(nearby(pair).length, 2);
  for (const group of data.groups)
    for (const row of standings(group))
      assert.equal(
        row.segments.reduce((a, b) => a + b),
        row.points,
      );
});
test('reactions replace one another, exclude the author and support pairs', () => {
  assert.deepEqual(reactTo(six, mine, 'upvote'), {});
  assert.ok(validated(six.members, other.owner, reactTo(six, other, 'upvote')));
  const one = data.posts.pair[0];
  assert.ok(validated(pair.members, one.owner, reactTo(pair, one, 'upvote')));
  assert.ok(!validated(pair.members, one.owner, reactTo(pair, one, 'needs more proof')));
});
test('votes require three members and an eligible current post, with ties retained', () => {
  assert.deepEqual(candidates(pair, data.posts.pair), []);
  assert.deepEqual(tally(pair, data.posts.pair, data.friends[0]).leaders, []);
  assert.equal(tally(six, posts).leaders.length, 3);
  assert.deepEqual(tally(six, posts, other.owner).leaders, [other.owner]);
  assert.ok(!tally(six, [...posts, { ...mine, week: 0 }], 'me').votes.has('me'));
  assert.ok(!tally(six, posts, data.friends[5]).votes.has(data.friends[5]));
});
test('pal weeks use direct sharing and mutual check-ins, never a private entry', () => {
  const name = data.friends[3];
  const goal = { ...data.goals[3], pals: [name] };
  assert.equal(sharedWeeks(name, data.history, data.goals, true), 0);
  assert.equal(sharedWeeks(name, data.history, [goal], true), 1);
  const updated = { ...goal, entries: [...goal.entries, { ...goal.entries[0], week: 0 }] };
  assert.equal(sharedWeeks(name, data.history, [updated], false), 1);
  assert.equal(sharedWeeks(name, data.history, [updated], true), 2);
});
