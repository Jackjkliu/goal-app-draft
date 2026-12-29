import { test, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import type { PGlite } from '@electric-sql/pglite';
import { openWorld } from './world.ts';
import { groupRun, mayChange, progress, type GroupGoal } from '../src/groupGoalRules.ts';
import { addDays } from '../src/days.ts';

const [june, ian, eve, rowan] = [1, 2, 3, 4].map((n) => '00000000-0000-4000-8000-00000000000' + n);
// The database's own day, so the test agrees with it at any hour.
const today = new Date().toISOString().slice(0, 10);
const yesterday = addDays(today, -1);
const week = addDays(today, -((new Date(today).getUTCDay() + 6) % 7));
let db: PGlite, as: Awaited<ReturnType<typeof openWorld>>['as'];
let group: string;

before(async () => ({ db, as } = await openWorld()));
after(() => db.close());
beforeEach(async () => {
  await db.exec('delete from auth.users; delete from groups');
  for (const [who, name] of [[june, 'June'], [ian, 'Ian'], [eve, 'Eve'], [rowan, 'Rowan']]) {
    await db.query('insert into auth.users values ($1)', [who]);
    await db.query('insert into profiles (id, username) values ($1, $2)', [who, name]);
  }
  group = (await as<{ g: string }>(june, "select create_group('Club', '', $1) as g", [week]))[0].g;
  await add(ian);
});
const add = (who: string) => db.query('insert into group_members (group_id, person, joined_week) values ($1, $2, $3)', [group, who, week]);
const create = async (who = june, daily = true, photo: string | null = null) =>
  (await as<{ g: string }>(who, "select create_group_goal($1, 'Study', '3 hours', 'sky', $3, true, $2) as g", [group, daily, photo]))[0].g;
const mark = (who: string, goal: string, day = today, yes = true) => as(who, 'select mark_group_goal($1, $2, $3)', [goal, day, yes]);
const mine = async (who: string) => (await as<{ g: GroupGoal[] }>(who, 'select my_group_goals() as g'))[0].g;
const no = /Not allowed|Not in this group|permission denied/;

test('the group streak grows only once everyone has done it', async () => {
  const goal = await create();
  await mark(june, goal, yesterday);
  await mark(june, goal);
  let [g] = await mine(ian);
  assert.deepEqual([g.title, g.target, g.color, g.daily, g.maker, g.wins], ['Study', '3 hours', 'sky', true, june, []]);
  assert.deepEqual(progress(g, today), { counting: [june, ian], done: [june] });
  assert.equal(groupRun(g, today, week), 0);
  await mark(ian, goal, yesterday);
  assert.equal(groupRun((await mine(ian))[0], today, week), 1);
  await mark(ian, goal);
  await mark(ian, goal);
  assert.equal(groupRun((await mine(june))[0], today, week), 2);
  // Undoing takes the day back.
  await mark(ian, goal, today, false);
  assert.deepEqual((await mine(june))[0].wins, [yesterday]);
});

test('someone who joins later starts with the next day or week, and can’t break a win', async () => {
  const [daily, weekly] = [await create(), await create(june, false)];
  for (const who of [june, ian]) {
    await mark(who, daily);
    await mark(who, weekly, week);
  }
  await add(eve);
  const [d, w] = await mine(eve);
  assert.deepEqual([d.wins, w.wins], [[today], [week]]);
  assert.deepEqual([d, w].map((g) => g.roster.find((r) => r.person === eve)!.starts), [addDays(today, 1), addDays(week, 7)]);
  assert.deepEqual(progress(d, today).counting, [june, ian]);
  assert.deepEqual(progress(d, addDays(today, 1)).counting, [june, ian, eve]);
  // Doing it early is fine.
  await mark(eve, daily);
  await mark(eve, daily, today, false);
  assert.deepEqual((await mine(eve))[0].wins, [today]);
});

test('leaving doesn’t hold the others up, and coming back counts as joining', async () => {
  const goal = await create();
  await mark(june, goal);
  await as(ian, 'select leave_group($1)', [group]);
  assert.deepEqual((await mine(june))[0].wins, [today]);
  assert.deepEqual(await mine(ian), []);
  await assert.rejects(mark(ian, goal), no);
  await db.query('update group_members set left_week = null where person = $1', [ian]);
  assert.equal((await mine(june))[0].roster.find((r) => r.person === ian)!.starts, addDays(today, 1));
  // A deleted account works the same way, and a deleted group takes its goals along.
  await add(eve);
  const next = await create();
  await mark(june, next);
  await mark(ian, next);
  await db.query('delete from auth.users where id = $1', [eve]);
  assert.deepEqual((await mine(june)).find((g) => g.id === next)!.wins, [today]);
  await db.exec('delete from groups');
  assert.equal((await db.query('select 1 from group_goals')).rows.length, 0);
});

test('outsiders see nothing, and only open days or this week can be marked', async () => {
  const [daily, weekly] = [await create(), await create(june, false)];
  assert.deepEqual(await mine(rowan), []);
  assert.deepEqual(await as(rowan, 'select * from group_goals'), []);
  await assert.rejects(mark(rowan, daily), no);
  await assert.rejects(create(rowan), no);
  await assert.rejects(mark(june, daily, addDays(today, -4)), no);
  await assert.rejects(mark(june, daily, addDays(today, 3)), no);
  await assert.rejects(mark(june, weekly, addDays(week, 1)), no);
  await assert.rejects(as(june, 'insert into group_goal_wins values ($1, $2)', [daily, today]), no);
  await assert.rejects(as(null, 'select my_group_goals()'), no);
});

test('whoever made it looks after it, and anyone can once they’ve left', async () => {
  const photo = june + '/00000000-0000-4000-8000-000000000009.jpg';
  const goal = await create(june, true, photo);
  const edit = (who: string, picture: string | null) =>
    as(who, "select edit_group_goal($1, 'Read', '', 'rose', $2, false)", [goal, picture]);
  await assert.rejects(create(ian, true, photo), /Not your photo/);
  await assert.rejects(edit(ian, photo), no);
  await assert.rejects(as(ian, 'select delete_group_goal($1)', [goal]), no);
  assert.equal(mayChange((await mine(ian))[0], ian), false);
  await edit(june, photo);
  await as(june, 'select leave_group($1)', [group]);
  const [g] = await mine(ian);
  assert.deepEqual([g.title, g.color, g.fade, mayChange(g, ian)], ['Read', 'rose', false, true]);
  // The photo already there can stay.
  await edit(ian, photo);
  await as(ian, 'select delete_group_goal($1)', [goal]);
  assert.deepEqual(await mine(ian), []);
  for (let n = 0; n < 10; n++) await create(ian);
  await assert.rejects(create(ian), /Too many goals/);
});

test('the admin decides who edits the group, and the role is never left empty', async () => {
  const about = async (who: string) => (await as<{ g: any }>(who, 'select my_groups() as g'))[0].g.groups[0];
  const rename = (who: string) => as(who, "select edit_group($1, 'Renamed', '')", [group]);
  const let_ = (who: string, yes: boolean) => as(who, 'select let_members_edit($1, $2)', [group, yes]);
  assert.deepEqual([(await about(ian)).admin, (await about(ian)).membersEdit], [june, true]);
  await rename(ian);
  await assert.rejects(let_(ian, false), no);
  await assert.rejects(let_(rowan, false), no);
  await let_(june, false);
  await assert.rejects(rename(ian), no);
  await rename(june);
  // Members can't hand themselves the role.
  await assert.rejects(as(ian, 'update groups set admin = $1', [ian]), /permission denied/);
  await add(eve);
  await as(june, 'select leave_group($1)', [group]);
  assert.equal((await about(eve)).admin, ian);
  await rename(ian);
  await db.query('update group_members set left_week = null where person = $1', [june]);
  assert.equal((await about(june)).admin, ian);
  await assert.rejects(rename(june), no);
  await db.query('delete from auth.users where id = $1', [ian]);
  assert.ok([june, eve].includes((await about(eve)).admin));
  const [{ g }] = await as<{ g: string }>(rowan, "select create_group('Quiet', '', $1, members_edit => false) as g", [week]);
  const [row] = (await db.query<{ admin: string; members_edit: boolean }>('select admin, members_edit from groups where id = $1', [g])).rows;
  assert.deepEqual(row, { admin: rowan, members_edit: false });
});
