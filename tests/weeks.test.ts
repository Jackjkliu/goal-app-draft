import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mondayOf, streak, streakRisk, targetFor, weekLabel } from '../src/weeks.ts';

test('weeks start on Monday by the local clock, across months and years', () => {
  assert.equal(mondayOf(new Date(2026, 11, 28, 0, 0)), '2026-12-28');
  assert.equal(mondayOf(new Date(2027, 0, 3, 23, 59)), '2026-12-28');
  assert.equal(mondayOf(new Date(2027, 0, 4, 0, 0)), '2027-01-04');
  // Clocks change on this Sunday in the US.
  assert.equal(mondayOf(new Date(2026, 2, 8, 23, 30)), '2026-03-02');
});

test('weeks are named by how long ago they were', () => {
  assert.equal(weekLabel('2026-12-28', '2026-12-28'), 'This week');
  assert.equal(weekLabel('2026-12-21', '2026-12-28'), 'Last week');
  assert.equal(weekLabel('2026-12-28', '2027-01-18'), '3 weeks ago');
  assert.equal(weekLabel('2027-01-04', '2026-12-28'), 'This week');
});

test('last week’s next step becomes this week’s target', () => {
  const goal = {
    target: 'First step',
    checkIns: [
      { week: '2026-12-21', next: 'Second step' },
      { week: '2026-12-28', next: 'Third step' },
    ],
  };
  assert.equal(targetFor(goal, '2026-12-21'), 'First step');
  assert.equal(targetFor(goal, '2026-12-28'), 'Second step');
  assert.equal(targetFor(goal, '2027-01-04'), 'Third step');
});

test('a streak counts weeks in a row and lasts until this week is over', () => {
  const now = '2027-01-04';
  assert.equal(streak([], now), 0);
  assert.equal(streak([now], now), 1);
  assert.equal(streak(['2026-12-28', '2026-12-21'], now), 2);
  assert.equal(streak([now, '2026-12-28', '2026-12-21'], now), 3);
  assert.equal(streak([now, '2026-12-21'], now), 1);
  assert.equal(streak(['2026-12-21'], now), 0);
});

test('the streak warning gives the real deadline, and only with a streak to lose', () => {
  const now = '2027-01-04';
  assert.equal(streakRisk([], now), null);
  assert.equal(streakRisk(['2026-12-14'], now), null);
  assert.match(streakRisk(['2026-12-28'], now)!, /1-week streak.*before this week ends/);
  assert.match(streakRisk([now, '2026-12-28'], now)!, /2-week streak.*by the end of next week/);
});
