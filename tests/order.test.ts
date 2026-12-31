import { test } from 'node:test';
import assert from 'node:assert/strict';
import { practiceBackend } from '../src/backend.ts';
import { arrange, asSort, cleanTag, sorts, tagsOf, type Sort } from '../src/order.ts';
import { openWorld } from './world.ts';

const daily = { done: false, run: 0 };
const group = (isDaily: boolean) => ({ daily: isDaily, done: false, status: '' });
const list = [
  { id: 'run', tag: 'Health' },
  { id: 'quant', daily, tag: 'School' },
  { id: 'read' },
  { id: 'gym', daily, tag: 'Health' },
  { id: 'study', group: group(true) },
  { id: 'club', group: group(false), tag: 'art' },
];
const order = (sort: Sort, goals: Parameters<typeof arrange>[0] = list) =>
  arrange(goals as typeof list, sort).map((g) => g.id).join(' ');

test('each order groups its goals and keeps the rest as they were', () => {
  assert.equal(order('Date added'), 'run quant read gym study club');
  assert.equal(order('Tag'), 'club run gym quant read study');
  assert.equal(order('Dailies first'), 'quant gym study run read club');
  assert.equal(order('Weeklies first'), 'run read club quant gym study');
  assert.equal(order('Groups first'), 'study club run quant read gym');
});

test('pinned goals stay on top in every order', () => {
  const pinned = list.map((g) => ({ ...g, pinned: g.id === 'read' || g.id === 'gym' }));
  for (const sort of sorts) assert.deepEqual(order(sort, pinned).split(' ').slice(0, 2).sort(), ['gym', 'read'], sort);
  assert.equal(order('Dailies first', pinned), 'gym read quant study run club');
});

test('a tag typed differently joins the one that exists', () => {
  assert.deepEqual(tagsOf(list), ['art', 'Health', 'School']);
  assert.equal(cleanTag(' school ', tagsOf(list)), 'School');
  assert.equal(cleanTag(' Music ', tagsOf(list)), 'Music');
  assert.equal(cleanTag('health', []), 'Health');
  assert.equal(cleanTag('  ', tagsOf(list)), '');
  assert.equal(asSort('Tag'), 'Tag');
  for (const odd of [null, 'gone']) assert.equal(asSort(odd), 'Date added');
});

test('tags and pins are private, and only for goals you take part in', async () => {
  const { db, as } = await openWorld();
  const [june, ian, eve] = [1, 2, 3].map((n) => '00000000-0000-4000-8000-00000000000' + n);
  for (const who of [june, ian, eve])
    await db.exec(`insert into auth.users values ('${who}'); insert into profiles (id, username) values ('${who}', 'A')`);
  await db.exec(`insert into pals (a, b) values ('${june}', '${ian}')`);
  const [{ id: run }] = await as<{ id: string }>(june, "insert into goals (title) values ('Run') returning id");
  await as(june, `insert into goal_shares (goal_id, pal) values ('${run}', '${ian}')`);
  const mark = (who: string | null, goal: string, rest: string) => as(who, `select mark_goal('${goal}', ${rest})`);
  const read = (who: string) => as(who, 'select tag, pinned from goal_marks order by id');

  // Changing one leaves the other alone.
  await mark(june, run, "words => ' Health '");
  await mark(june, run, 'pin => true');
  assert.deepEqual(await read(june), [{ tag: 'Health', pinned: true }]);
  await mark(june, run, "words => ''");
  assert.deepEqual(await read(june), [{ tag: '', pinned: true }]);

  // A pal who can see the goal can't see or change this, and nobody can skip the function.
  assert.deepEqual(await read(ian), []);
  for (const who of [ian, eve]) await assert.rejects(mark(who, run, 'pin => true'), /Not your goal/);
  await assert.rejects(mark(null, run, 'pin => true'), /permission denied/);
  await assert.rejects(as(null, 'select * from goal_marks'), /permission denied/);
  await assert.rejects(as(ian, `insert into goal_marks (person, goal_id) values ('${june}', '${run}')`), /permission denied/);
  await assert.rejects(mark(june, run, `words => '${'x'.repeat(21)}'`), /check/);

  // Each person in a group has their own.
  const [{ g: club }] = await as<{ g: string }>(june, "select create_group('Club', '', date_trunc('week', now())::date) as g");
  await db.exec(`insert into group_members (group_id, person, joined_week) values ('${club}', '${ian}', date_trunc('week', now())::date)`);
  const [{ id: study }] = (await db.query<{ id: string }>(
    `insert into group_goals (group_id, maker, title, target, color, photo_fade, daily) values ('${club}', '${june}', 'Study', '', 'sky', true, true) returning id`)).rows;
  await mark(june, study, "words => 'School'");
  await mark(ian, study, 'pin => true');
  assert.deepEqual(await read(ian), [{ tag: '', pinned: true }]);
  await assert.rejects(mark(eve, study, 'pin => true'), /Not your goal/);

  // They go when the goal does.
  await as(june, `delete from goals where id = '${run}'`);
  assert.deepEqual(await read(june), [{ tag: 'School', pinned: false }]);
});

test('practice mode keeps a tag and a pin', async () => {
  const kept = new Map<string, string>();
  const backend = practiceBackend({
    getItem: (k) => kept.get(k) ?? null,
    setItem: (k, v) => void kept.set(k, v),
    removeItem: (k) => void kept.delete(k),
  });
  const id = await backend.addGoal({ title: 'Run', target: '', color: 'sky' });
  await backend.markGoal(id, { tag: 'Health' });
  await backend.markGoal(id, { pinned: true });
  const [goal] = (await backend.home()).goals;
  assert.deepEqual([goal.tag, goal.pinned], ['Health', true]);
});
