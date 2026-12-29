import { test, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import type { PGlite } from '@electric-sql/pglite';
import { openWorld } from './world.ts';
import { dayOf, mondayOf } from '../src/weeks.ts';

const id = (n: number) => '00000000-0000-4000-8000-00000000000' + n;
const [june, ian, rowan] = [1, 2, 4].map(id);
const [read, walk, run] = [7, 8, 9].map(id);
const week = mondayOf(new Date());
const today = dayOf(new Date());
const no = /Not allowed|permission denied|row-level security/;
let db: PGlite, as: Awaited<ReturnType<typeof openWorld>>['as'];
let group: string;
before(async () => ({ db, as } = await openWorld()));
after(() => db.close());

const about = async (who: string) =>
  (await as<{ g: any }>(who, 'select my_groups() as g'))[0].g.groups.find((g: any) => g.id === group);
const turn = (who: string, yes: boolean) => as(who, 'select let_group_daily($1, $2)', [group, yes]);
const pick = (who: string, goal: string | null, w = week) => as(who, 'select set_group_daily($1, $2, $3)', [group, goal, w]);

beforeEach(async () => {
  await db.exec('delete from auth.users; delete from groups');
  for (const [who, name] of [[june, 'June'], [ian, 'Ian'], [rowan, 'Rowan']]) {
    await db.query('insert into auth.users values ($1)', [who]);
    await db.query('insert into profiles (id, username) values ($1, $2)', [who, name]);
  }
  await db.query('insert into pals values ($1, $2)', [june, ian]);
  await as(june, "insert into goals (id, title, daily) values ($1, 'Read', true), ($2, 'Walk', true)", [read, walk]);
  await as(june, "insert into goals (id, title) values ($1, 'Run')", [run]);
  group = (await as<{ g: string }>(june, "select create_group('Small Steps', '', $1) as g", [week]))[0].g;
  await as(june, 'select invite_to_group($1, $2)', [group, ian]);
  await as(ian, 'select answer_group_invite($1, true, $2)', [group, week]);
});

test('groups start without daily goals, and whoever can edit the group turns them on', async () => {
  assert.deepEqual([(await about(ian)).daily, (await about(ian)).dailies], [false, []]);
  await assert.rejects(pick(june, read), no);
  await assert.rejects(turn(rowan, true), no);
  await turn(ian, true);
  assert.equal((await about(june)).daily, true);
  await as(june, 'select let_members_edit($1, false)', [group]);
  await assert.rejects(turn(ian, false), no);
  await turn(june, false);
});

test('the group sees a picked goal’s name and days since that week, and nothing else', async () => {
  await turn(june, true);
  await db.query("insert into goal_days (goal_id, day, note) values ($1, $2::date - 1, 'before'), ($1, $3, 'secret words')", [read, week, today]);
  await pick(june, read);
  assert.deepEqual((await about(ian)).dailies, [{ person: june, goal: read, title: 'Read', days: [today] }]);
  assert.equal((await as(ian, 'select * from goals')).length, 0);
  assert.equal((await as(ian, 'select * from goal_days')).length, 0);
  await assert.rejects(as(ian, 'update group_members set daily_goal = null'), no);
  assert.deepEqual((await as<{ d: unknown }>(rowan, 'select private.group_dailies($1) as d', [group]))[0].d, []);
});

test('only your own daily goals can be picked, for this week', async () => {
  await turn(june, true);
  await assert.rejects(pick(june, run), no);
  await assert.rejects(pick(ian, read), no);
  await assert.rejects(pick(rowan, null), no);
  await assert.rejects(pick(june, read, '2020-01-06'), no);
  await pick(june, read);
  await pick(june, walk);
  assert.deepEqual((await about(ian)).dailies.map((d: any) => d.title), ['Walk']);
  await as(june, 'delete from goals where id = $1', [walk]);
  assert.deepEqual((await about(ian)).dailies, []);
});

test('it never earns points, and taking it out, leaving or turning it off hides it', async () => {
  await turn(june, true);
  await as(june, 'insert into goal_days (goal_id, day) values ($1, $2)', [read, today]);
  await pick(june, read);
  assert.deepEqual((await about(ian)).marks, []);
  await pick(june, null);
  assert.deepEqual((await about(ian)).dailies, []);
  await pick(june, read);
  await turn(june, false);
  await turn(june, true);
  assert.deepEqual((await about(ian)).dailies, []);
  await pick(june, read);
  await as(june, 'select leave_group($1)', [group]);
  assert.deepEqual((await about(ian)).dailies, []);
  assert.equal((await db.query('select 1 from group_members where daily_goal is not null')).rows.length, 0);
});
