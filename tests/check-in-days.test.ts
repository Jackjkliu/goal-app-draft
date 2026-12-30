import { test } from 'node:test';
import assert from 'node:assert/strict';
import { practice, practiceBackend } from '../src/backend.ts';
import { checkInDue, checkInText, missedWeek } from '../src/weeks.ts';
import { openWorld } from './world.ts';

// 2026-12-28 is a Monday. Noon keeps the date the same in any nearby time zone.
const week = '2026-12-28', next = '2027-01-04';
const entry = (day: string, monday = week) => ({ week: monday, at: day + 'T12:00:00' });
const goal = (more: object = {}) => ({ checkIns: [] as { week: string; at?: string }[], since: week + 'T12:00:00', ...more });

test('a reminder starts on the day picked, or on Friday without one', () => {
  assert.equal(checkInDue(goal(), week, '2026-12-31'), null);
  assert.equal(checkInDue(goal(), week, '2027-01-01'), 'The week ends on Sunday');
  const wednesday = goal({ checkInDay: 3 });
  assert.equal(checkInDue(wednesday, week, '2026-12-29'), null);
  assert.equal(checkInDue(wednesday, week, '2026-12-30'), 'Today is your check-in day');
  assert.equal(checkInDue(wednesday, week, '2027-01-03'), 'Your check-in day was Wednesday');
  assert.equal(checkInDue(goal({ checkInDay: 7 }), week, '2027-01-03'), 'Today is your check-in day');
});

test('checking in quiets only that goal, and daily goals are left alone', () => {
  assert.equal(checkInDue(goal({ checkInDay: 3, checkIns: [entry(week)] }), week, '2026-12-30'), null);
  assert.ok(checkInDue(goal({ checkInDay: 3, checkIns: [entry(week)] }), next, '2027-01-06'));
  assert.equal(checkInDue(goal({ daily: true }), week, '2027-01-03'), null);
  assert.equal(missedWeek(goal({ daily: true }), '2027-03-01'), false);
});

test('the card names the day', () => {
  const thursday = goal({ checkInDay: 4 });
  assert.equal(checkInText(goal(), week, week), null);
  assert.equal(checkInText(thursday, week, '2026-12-30'), 'Check in on Thursdays');
  assert.equal(checkInText(thursday, week, '2026-12-31'), 'Check in today');
  assert.equal(checkInText(thursday, week, '2027-01-01'), 'Check-in day was Thursday');
  assert.equal(checkInText({ ...thursday, checkIns: [entry(week)] }, week, '2026-12-31'), 'Check in on Thursdays');
});

test('a missed week is more than 7 days since the last check-in, or since the start', () => {
  assert.equal(missedWeek(goal(), '2027-01-04'), false);
  assert.equal(missedWeek(goal(), '2027-01-05'), true);
  const done = goal({ since: '2026-11-01T12:00:00', checkIns: [entry('2026-12-30')] });
  assert.equal(missedWeek(done, '2027-01-06'), false);
  assert.equal(missedWeek(done, '2027-01-07'), true);
  assert.equal(missedWeek({ ...done, finishBy: '2027-01-05' }, '2027-01-07'), false);
  // Shared today, so a pal can't yet tell what came before.
  assert.equal(missedWeek(goal({ since: '2027-01-07T12:00:00', checkIns: [entry('2026-12-30')] }), '2027-01-07'), false);
});

test('checking in early never counts as a miss before the next day picked has passed', () => {
  const sunday = goal({ checkInDay: 7, checkIns: [entry(week)] });
  assert.equal(missedWeek(sunday, '2027-01-10'), false);
  assert.equal(missedWeek(sunday, '2027-01-11'), true);
  const monday = goal({ checkInDay: 1, checkIns: [entry('2027-01-03')] });
  assert.equal(missedWeek(monday, '2027-01-10'), false);
  assert.equal(missedWeek(monday, '2027-01-11'), true);
});

test('only the owner sets the day and the pal switch, and both start off', async () => {
  const { db, as } = await openWorld();
  const [june, ian] = [1, 2].map((n) => '00000000-0000-4000-8000-00000000000' + n);
  for (const who of [june, ian])
    await db.exec(`insert into auth.users values ('${who}'); insert into profiles (id, username) values ('${who}', 'A')`);
  await db.exec(`insert into pals (a, b) values ('${june}', '${ian}')`);
  // As the app before this one makes a goal.
  const [{ id }] = await as<{ id: string }>(june, "insert into goals (title) values ('Run') returning id");
  const read = async (who: string) => (await as(who, 'select check_in_day, nudge_me from goals'))[0];
  assert.deepEqual(await read(june), { check_in_day: null, nudge_me: false });
  await as(june, `insert into goal_shares (goal_id, pal) values ('${id}', '${ian}')`);
  await as(june, 'update goals set check_in_day = 7, nudge_me = true');
  await as(ian, 'update goals set check_in_day = 1, nudge_me = false');
  assert.deepEqual(await read(ian), { check_in_day: 7, nudge_me: true });
  for (const bad of [0, 8]) await assert.rejects(as(june, 'update goals set check_in_day = ' + bad), /check/);
  // What a pal's 7 days are counted from.
  const [share] = await as<{ shared_at: Date }>(ian, 'select shared_at from goal_shares');
  assert.ok(share.shared_at);
});

test('practice mode keeps the day, the switch and when a check-in was made', async () => {
  const kept = new Map<string, string>();
  const backend = practiceBackend({
    getItem: (k) => kept.get(k) ?? null,
    setItem: (k, v) => void kept.set(k, v),
    removeItem: (k) => void kept.delete(k),
  });
  await backend.join(practice.invite, 'June', week);
  const id = await backend.addGoal({ title: 'Run', target: '', color: 'sky', checkInDay: 3, nudgeMe: true });
  const mine = async () => (await backend.home()).goals.find((g) => g.id === id)!;
  await backend.checkIn(id, { week, text: 'Ran', met: true, next: '' });
  const { at } = (await mine()).checkIns[0];
  await backend.checkIn(id, { week, text: 'Ran far', met: true, next: '' });
  assert.ok(at);
  assert.equal((await mine()).checkIns[0].at, at);
  await backend.editGoal(id, { title: 'Run', target: '', color: 'sky' });
  assert.equal((await mine()).checkInDay, 3);
  await backend.editGoal(id, { title: 'Run', target: '', color: 'sky', checkInDay: null, nudgeMe: false });
  assert.deepEqual([(await mine()).checkInDay, (await mine()).nudgeMe], [null, false]);
});
