import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isNewCheckIn, updateSeen } from '../src/news.ts';

const entry = { week: '2026-12-28', text: 'Ran a mile', met: true, next: 'Run two' };
const goal = { id: 'a', title: 'Run', target: '', mine: false, owner: 'Mira', checkIns: [entry], sharedWith: [] };

test('a check-in nobody has opened is new', () => {
  assert.equal(isNewCheckIn(entry, undefined), true);
});

test('a goal without check-ins has nothing new', () => {
  assert.equal(isNewCheckIn(undefined, undefined), false);
  assert.equal(isNewCheckIn(undefined, entry), false);
});

test('a check-in that was already opened is not new', () => {
  assert.equal(isNewCheckIn({ ...entry }, entry), false);
});

test('the next week’s check-in is new, even with the same words', () => {
  assert.equal(isNewCheckIn({ ...entry, week: '2027-01-04' }, entry), true);
});

test('opening a pal’s goal marks only that goal as read', () => {
  const other = { ...goal, id: 'b' };
  assert.deepEqual(updateSeen({}, [goal, other]), {});
  assert.deepEqual(updateSeen({}, [goal, other], 'a'), { a: entry });
  assert.deepEqual(updateSeen({ a: entry }, [goal, other], 'b'), { a: entry, b: entry });
  assert.deepEqual(updateSeen({}, [{ ...goal, mine: true }], 'a'), {});
});

test('what a pal wrote is forgotten once they stop sharing', () => {
  assert.deepEqual(updateSeen({ a: entry }, []), {});
});
