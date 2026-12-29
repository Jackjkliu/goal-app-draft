import { test } from 'node:test';
import assert from 'node:assert/strict';
import { candidates, firstWeek, isValidated, leaders, nearby, standings, type Group } from '../src/groupRules.ts';
import { shiftWeek, weekRange } from '../src/weeks.ts';

const last = '2026-12-21', now = '2026-12-28';
const member = (id: string, joined = last, left: string | null = null) => ({ id, goal: null, joined, left });
const mark = (person: string, week: string, met = true) => ({ person, week, met, goal: null });
const up = (owner: string, week: string, person: string) => ({ owner, week, person, kind: 'upvote' as const });
const base: Group = {
  id: 'g', name: 'Small Steps', description: '', color: 'moss', prize: '', admin: null, membersEdit: true, daily: false, dailies: [], members: ['a', 'b', 'c'].map((id) => member(id)),
  marks: [], reactions: [], votes: [], myVotes: [], invited: [],
};
const points = (group: Group) => Object.fromEntries(standings(group, now).map((r) => [r.id, r.points]));

test('points follow the owner’s scoring, and ties for the vote each win', () => {
  const group: Group = {
    ...base,
    marks: [mark('a', last), mark('b', last), mark('c', last, false)],
    reactions: [up('a', last, 'b'), up('a', last, 'c'), up('b', last, 'c')],
    votes: [{ week: last, person: 'a', votes: 1 }, { week: last, person: 'b', votes: 1 }],
  };
  // b has only one response out of the two needed.
  assert.deepEqual(points(group), { a: 35, b: 15, c: 10 });
  assert.deepEqual(standings(group, now)[0].segments, [10, 20, 5]);
});

test('this week’s vote adds nothing until the week is over', () => {
  const group = { ...base, marks: [mark('a', now)], votes: [{ week: now, person: 'a', votes: 2 }] };
  assert.deepEqual(leaders(group, now), ['a']);
  assert.equal(points(group).a, 10);
  assert.equal(standings(group, '2027-01-04')[0].points, 15);
});

test('someone joining or leaving later doesn’t change an old week', () => {
  const pair: Group = {
    ...base, members: [member('a'), member('b')], marks: [mark('a', last)], reactions: [up('a', last, 'b')],
  };
  assert.equal(points(pair).a, 30);
  assert.equal(points({ ...pair, members: [...pair.members, member('c', now)] }).a, 30);
  const left = { ...pair, members: [member('a'), member('b', last, now)] };
  assert.deepEqual(points(left), { a: 30 });
});

test('proof requests never cost points, and a missed target can’t be validated', () => {
  const doubt = { ...up('a', last, 'b'), kind: 'needs more proof' as const };
  const group = { ...base, marks: [mark('a', last)], reactions: [doubt, { ...doubt, person: 'c' }] };
  assert.equal(points(group).a, 10);
  assert.equal(isValidated({ ...group, reactions: [doubt, up('a', last, 'c')] }, mark('a', last)), true);
  assert.equal(isValidated({ ...group, reactions: [up('a', last, 'b'), up('a', last, 'c')] }, mark('a', last, false)), false);
});

test('you can vote for others who checked in, with three or more people', () => {
  const marks = [mark('a', now), mark('b', now), mark('c', last)];
  assert.deepEqual(candidates({ ...base, marks }, 'a', now), ['b']);
  assert.deepEqual(candidates({ ...base, marks, members: base.members.slice(0, 2) }, 'a', now), []);
});

test('equal points share a rank, and the card shows only your neighbours', () => {
  const group = { ...base, members: ['a', 'b', 'c', 'd'].map((id) => member(id)), marks: [mark('b', last), mark('c', last)] };
  const rows = standings(group, now);
  assert.deepEqual(rows.map((r) => [r.id, r.rank]), [['b', 1], ['c', 1], ['a', 3], ['d', 3]]);
  assert.deepEqual(nearby(rows, 'd').map((r) => r.id), ['a', 'd']);
});

test('each week has its own board, and all time adds them up', () => {
  const group: Group = {
    ...base,
    members: [member('a'), member('b'), member('c', now)],
    marks: [mark('a', last), mark('b', now), mark('a', now)],
    reactions: [up('a', last, 'b')],
  };
  const board = (week?: string) => standings(group, now, week).map((r) => [r.id, r.points, r.rank]);
  // c joined later, so isn't on last week's board.
  assert.deepEqual(board(last), [['a', 30, 1], ['b', 0, 2]]);
  assert.deepEqual(board(now), [['a', 10, 1], ['b', 10, 1], ['c', 0, 3]]);
  assert.deepEqual(board(), [['a', 40, 1], ['b', 10, 2], ['c', 0, 3]]);
  // A new week starts at zero without losing anything.
  assert.deepEqual(standings(group, '2027-01-04', '2027-01-04').map((r) => r.points), [0, 0, 0]);
  assert.equal(standings(group, '2027-01-04')[0].points, 40);
  assert.equal(firstWeek(group, now), last);
  assert.equal(weekRange(now), 'Dec 28 – Jan 3');
  assert.equal(shiftWeek(now, -1), last);
});
