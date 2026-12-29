import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addDays, bestRun, dayRun } from '../src/days.ts';
import { feed, isNewCheckIn, latestNews } from '../src/news.ts';
import { openWorld } from './world.ts';

const today = '2027-01-02';
const back = (...ago: number[]) => ago.map((n) => addDays(today, -n));

test('a run stands until today is over, and a gap ends it', () => {
  assert.equal(dayRun([], today), 0);
  assert.equal(dayRun(back(0), today), 1);
  assert.equal(dayRun(back(3, 1, 2), today), 3);
  assert.equal(dayRun(back(0, 1, 2, 4), today), 3);
  assert.equal(dayRun(back(2, 3), today), 0);
  assert.equal(bestRun(back(0, 2, 3, 4, 9)), 3);
  assert.equal(bestRun([]), 0);
});

test('a shared day is news, a private one isn’t', () => {
  const goal = { id: 'a', title: 'Eat well', target: '', color: 'sky', mine: false, owner: 'June', ownerId: 'j', checkIns: [], sharedWith: [], daily: true };
  const day = { day: today, note: 'Yes!', shared: true, run: 4 };
  assert.equal(latestNews({ ...goal, days: [{ ...day, shared: false }] }), undefined);
  const news = latestNews({ ...goal, days: [day] });
  assert.equal(news?.text, 'Yes!');
  assert.equal(isNewCheckIn(news, undefined), true);
  assert.equal(feed([{ ...goal, id: 'quiet', days: [] }, { ...goal, days: [day] }], {}, '2026-12-28')[0].id, 'a');
});

test('daily goals: pals see only shared days, and groups never do', async () => {
  const { db, as } = await openWorld();
  const [june, ian, eve] = [1, 2, 3].map((n) => '00000000-0000-4000-8000-00000000000' + n);
  for (const who of [june, ian, eve])
    await db.exec(`insert into auth.users values ('${who}'); insert into profiles (id, username) values ('${who}', 'A')`);
  await db.exec(`insert into pals (a, b) values ('${june}', '${ian}')`);
  const add = async (daily: boolean) =>
    (await as<{ id: string }>(june, "insert into goals (title, daily) values ('Eat well', $1) returning id", [daily]))[0].id;
  const [goal, weekly] = [await add(true), await add(false)];
  const day = (ago: number) => addDays(new Date().toISOString().slice(0, 10), -ago);
  const tick = (who: string, id: string, ago: number) =>
    as(who, 'insert into goal_days (goal_id, day) values ($1, $2)', [id, day(ago)]);
  const seen = (who: string) =>
    as(who, 'select day::text, note, run from goal_days order by day desc');
  await tick(june, goal, 0);
  await tick(june, goal, 1);
  await assert.rejects(tick(june, goal, 1), /duplicate/);
  for (const ago of [-3, 4]) await assert.rejects(tick(june, goal, ago), /row-level security/);
  await assert.rejects(tick(ian, goal, 0), /row-level security/);
  await assert.rejects(tick(june, weekly, 0), /row-level security/);
  // An older gap doesn't count toward the run.
  await db.query('insert into goal_days (goal_id, day) values ($1, $2), ($1, $3)', [goal, day(2), day(5)]);

  await as(june, "insert into goal_shares (goal_id, pal, from_week) values ($1, $2, date_trunc('week', now() at time zone 'utc')::date)", [goal, ian]);
  assert.deepEqual(await seen(ian), []);
  await as(june, "update goal_days set shared = true, note = 'Proud' where day = $1", [day(0)]);
  assert.deepEqual(await seen(ian), [{ day: day(0), note: 'Proud', run: 3 }]);
  assert.deepEqual(await seen(eve), []);
  assert.equal((await seen(june)).length, 4);
  await assert.rejects(as(june, 'update goal_days set run = 99'), /permission denied/);
  await as(ian, "update goal_days set note = 'x'");
  await as(ian, 'delete from goal_days');
  assert.equal((await seen(ian))[0].note, 'Proud');
  await as(june, "update goal_days set shared = false, note = ''");
  assert.deepEqual(await seen(ian), []);

  const { rows } = await db.query<{ w: string }>("select date_trunc('week', now() at time zone 'utc')::date::text as w");
  const [{ g }] = await as<{ g: string }>(june, "select create_group('Club', '', $1) as g", [rows[0].w]);
  await assert.rejects(as(june, 'select set_group_goal($1, $2, $3)', [g, goal, rows[0].w]), /Daily goals/);
  await assert.rejects(
    as(june, "insert into entries (goal_id, week_start, text, met, next) values ($1, $2, 'a', true, '')", [goal, rows[0].w]),
    /Daily goals/,
  );
  await assert.rejects(as(june, 'update goals set daily = false'), /permission denied/);
  await as(june, 'delete from goals');
  assert.equal((await db.query('select * from goal_days')).rows.length, 0);
});
