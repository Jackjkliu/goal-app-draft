import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Home, SharedGoal } from '../src/backend.ts';
import { addDays } from '../src/days.ts';
import { isNewCheckIn } from '../src/news.ts';
import { otherAim, switchText } from '../src/switchRules.ts';
import { missedWeek } from '../src/weeks.ts';
import { openWorld } from './world.ts';

const week = '2026-12-28';
const today = '2027-01-01';
const entry = (w: string, next = 'More') => ({ week: w, text: 'Ran', met: true, next });
const day = (d: string) => ({ day: d, note: '', shared: false, run: null });
const goal: SharedGoal = { id: 'a', title: 'Run', target: 'A mile', color: 'sky', mine: true, owner: 'June', ownerId: 'j', checkIns: [], sharedWith: [], days: [] };
const home = (goals: SharedGoal[], weeks: string[] = [], groups: unknown[] = []) => ({ id: 'j', goals, weeks, groups }) as unknown as Home;

test('switching the only weekly goal warns when a weekly streak is at stake', () => {
  const g = { ...goal, checkIns: [entry(week)] };
  assert.match(switchText(g, home([g], [week]), week, today).risk!, /only weekly goal.*your 1-week streak is at risk/);
  assert.equal(switchText(g, home([g]), week, today).risk, null);
  assert.equal(switchText(g, home([g, { ...goal, id: 'b' }], [week]), week, today).risk, null);
  assert.match(switchText(g, home([g], [week]), week, today).notes[0], /check-ins are saved/);
});

test('switching to weekly names the daily streak that stops, and only if there is one', () => {
  const g = { ...goal, daily: true, days: [today, addDays(today, -1)].map(day) };
  assert.match(switchText(g, home([g]), week, today).notes.join(' '), /2-day streak stops.*badges are saved/);
  assert.doesNotMatch(switchText({ ...g, days: [] }, home([g]), week, today).notes.join(' '), /stops|saved/);
});

test('groups it was picked for are named, each for its own kind', () => {
  const groups = [
    { name: 'Club', members: [{ id: 'j', goal: 'a' }], dailies: [] },
    { name: 'Gym', members: [{ id: 'j', goal: null }], dailies: [{ person: 'j', goal: 'a' }] },
  ];
  const text = (daily: boolean) => switchText({ ...goal, daily }, home([goal], [], groups), week, today).notes.join(' ');
  assert.match(text(false), /another goal in Club\. Points/);
  assert.match(text(true), /another daily goal in Gym\./);
});

test('the target offered is the one it had as that kind', () => {
  assert.deepEqual(otherAim({ ...goal, otherTarget: 'Any run' }, week), { text: 'Any run', label: 'What makes a good day?' });
  const daily = { ...goal, daily: true, otherTarget: 'A mile' };
  assert.deepEqual(otherAim(daily, week), { text: 'A mile', label: 'This week’s target' });
  assert.deepEqual(otherAim({ ...daily, checkIns: [entry(week, 'Two')] }, week), { text: 'Two', label: 'Next week’s target' });
});

test('a goal that just became weekly isn’t late for a check-in', () => {
  const old = [entry('2026-11-02')];
  assert.equal(missedWeek({ checkIns: old, since: '2026-11-01T12:00:00Z' }, today), true);
  assert.equal(missedWeek({ checkIns: old, since: '2026-12-31T12:00:00Z' }, today), false);
});

test('old news isn’t new again after a switch, but later news is', () => {
  const shared = (d: string) => ({ ...entry(d), next: '' });
  const checked = { ...entry(week), at: '2026-12-31T10:00:00Z' };
  assert.equal(isNewCheckIn(checked, shared('2026-12-30')), true);
  assert.equal(isNewCheckIn({ ...checked, at: '2026-12-29T10:00:00Z' }, shared('2026-12-30')), false);
  assert.equal(isNewCheckIn(shared('2026-12-30'), checked), false);
  assert.equal(isNewCheckIn(shared('2027-01-01'), checked), true);
});

test('the database keeps both histories, both targets and all points', async () => {
  const { db, as } = await openWorld();
  const [june, ian] = [1, 2].map((n) => '00000000-0000-4000-8000-00000000000' + n);
  for (const who of [june, ian])
    await db.exec(`insert into auth.users values ('${who}'); insert into profiles (id, username) values ('${who}', 'A')`);
  const one = async <T,>(sql: string, args: unknown[] = []) => (await db.query<T>(sql, args)).rows[0];
  const { w, t } = await one<{ w: string; t: string }>("select date_trunc('week', now() at time zone 'utc')::date::text w, (now() at time zone 'utc')::date::text t");
  const [{ id }] = await as<{ id: string }>(june, "insert into goals (title, target) values ('Run', 'A mile') returning id");
  const [{ g }] = await as<{ g: string }>(june, "select create_group('Club', '', $1) g", [w]);
  await as(june, 'select let_group_daily($1, true)', [g]);
  await as(june, 'select set_group_goal($1, $2, $3)', [g, id, w]);
  const check = () => as(june, "insert into entries (goal_id, week_start, text, met, next) values ($1, $2, 'Ran', true, 'Two miles')", [id, w]);
  const tick = () => as(june, 'insert into goal_days (goal_id, day) values ($1, $2)', [id, t]);
  const flip = (who: string | null, daily: boolean, aim = '') => as(who, 'select switch_goal($1, $2, $3)', [id, daily, aim]);
  const now = () => one<{ daily: boolean; target: string; other_target: string; fresh: boolean }>('select daily, target, other_target, switched_at is not null fresh from goals');
  const picks = () => one('select goal_id, daily_goal from group_members');
  const left = () => one('select (select count(*)::int from entries) checks, (select count(*)::int from goal_days) days, (select count(*)::int from group_marks) marks, (select count(*)::int from active_weeks) weeks');
  await check();
  await assert.rejects(flip(ian, true), /Not your goal/);
  await assert.rejects(flip(null, true), /permission denied/);
  await assert.rejects(as(june, 'update goals set daily = true'), /permission denied/);
  await assert.rejects(as(june, "update goals set switched_at = now(), other_target = 'x'"), /permission denied/);

  await flip(june, true, ' Any run ');
  assert.deepEqual(await now(), { daily: true, target: 'Any run', other_target: 'A mile', fresh: true });
  assert.deepEqual(await picks(), { goal_id: null, daily_goal: null });
  await assert.rejects(check(), /Daily goals/);
  await tick();
  await as(june, 'select set_group_daily($1, $2, $3)', [g, id, w]);
  // Asking for what it already is changes nothing.
  await flip(june, true, 'Other');
  assert.equal((await now()).target, 'Any run');

  await flip(june, false, 'Three miles');
  assert.deepEqual(await now(), { daily: false, target: 'A mile', other_target: 'Any run', fresh: true });
  assert.deepEqual(await picks(), { goal_id: null, daily_goal: null });
  assert.deepEqual(await one('select next from entries'), { next: 'Three miles' });
  await assert.rejects(tick(), /row-level security|duplicate/);
  assert.deepEqual(await left(), { checks: 1, days: 1, marks: 1, weeks: 1 });
});
