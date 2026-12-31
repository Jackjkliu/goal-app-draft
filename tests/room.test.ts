import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { SharedGoal } from '../src/backend.ts';
import type { Group } from '../src/groupRules.ts';
import { growthOf, housePlants, kindOf, kinds, myPlants, roomText } from '../src/roomRules.ts';

const now = '2026-12-28';
const goal = (id: string, more: Partial<SharedGoal> = {}) =>
  ({ id, title: id, color: 'moss', mine: true, checkIns: [], ...more }) as unknown as SharedGoal;

test('growth counts each week once and knows how long it’s been', () => {
  assert.deepEqual(growthOf([], now), { checkIns: 0, met: 0, quiet: null });
  const marks = [
    { week: '2026-12-07', met: true },
    { week: '2026-12-14', met: false },
    { week: '2026-12-14', met: true },
  ];
  assert.deepEqual(growthOf(marks, now), { checkIns: 2, met: 2, quiet: 2 });
  // Across a daylight saving change, and from a later time zone.
  assert.equal(growthOf([{ week: '2026-10-26', met: true }], '2026-11-02').quiet, 1);
  assert.equal(growthOf([{ week: '2027-01-04', met: true }], now).quiet, 0);
});

test('your room holds your own goals, and a daily goal’s ticks count by week', () => {
  const days = ['2026-12-28', '2026-12-27', '2026-12-21'].map((day) => ({ day, note: '', shared: false, run: null }));
  const seen = myPlants([goal('read', { daily: true, days }), goal('theirs', { mine: false }), goal('run')], now);
  assert.deepEqual(seen.map((p) => [p.id, p.tended]), [['read', true], ['run', false]]);
});

test('a group’s house has one plant for each current member', () => {
  const group = {
    members: [{ id: 'a', left: null }, { id: 'b', left: null }, { id: 'c', left: now }],
    marks: [{ person: 'a', week: now, met: true, goal: null }, { person: 'c', week: now, met: true, goal: null }],
  } as unknown as Group;
  const house = housePlants(group, (id) => ({ name: id, color: 'sky' }), now);
  assert.deepEqual(house.map((p) => [p.id, p.tended]), [['a', true], ['b', false]]);
  assert.equal(roomText(house), '1 of 2 watered this week');
});

test('a plant keeps its kind, and every kind turns up', () => {
  assert.equal(kindOf('goal-1'), kindOf('goal-1'));
  assert.equal(new Set(Array.from({ length: 40 }, (_, i) => kindOf('goal-' + i))).size, kinds.length);
});
