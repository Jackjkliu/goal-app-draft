import { test } from 'node:test';
import assert from 'node:assert/strict';
import { feed } from '../src/news.ts';
import { openWorld } from './world.ts';

test('a muted goal sends no updates, and only the person who muted it knows', async () => {
  const { db, as } = await openWorld();
  const [june, ian, eunice] = [1, 2, 3].map((n) => '00000000-0000-4000-8000-00000000000' + n);
  for (const who of [june, ian, eunice])
    await db.exec(`insert into auth.users values ('${who}'); insert into profiles (id, username) values ('${who}', 'A')`);
  await db.exec(`insert into pals (a, b) values ('${june}', '${ian}'), ('${june}', '${eunice}')`);
  const make = async (title: string) => {
    const [{ id }] = await as<{ id: string }>(june, `insert into goals (title) values ('${title}') returning id`);
    for (const pal of [ian, eunice]) await as(june, `insert into goal_shares (goal_id, pal) values ('${id}', '${pal}')`);
    return id;
  };
  const [run, read] = [await make('Run'), await make('Read')];
  const [secret] = await as<{ id: string }>(june, "insert into goals (title) values ('Secret') returning id");
  const mute = (who: string, goal: string) => as(who, `insert into goal_mutes (goal_id) values ('${goal}')`);
  const checkIn = (goal: string) =>
    as(june, `insert into entries (goal_id, week_start, met) values ('${goal}', date_trunc('week', now())::date, true)
      on conflict (goal_id, week_start) do nothing`);
  const heard = async (who: string) =>
    (await as<{ goal_id: string }>(who, "select goal_id from notices where kind = 'check_in'")).map((n) => n.goal_id);

  await mute(ian, run);
  await checkIn(run);
  await checkIn(read);
  assert.deepEqual(await heard(ian), [read]);
  assert.deepEqual((await heard(eunice)).sort(), [run, read].sort());
  // Still there to open, and private to Ian.
  assert.equal((await as(ian, `select 1 from entries where goal_id = '${run}'`)).length, 1);
  for (const who of [june, eunice]) assert.deepEqual(await as(who, 'select * from goal_mutes'), []);
  await as(june, 'delete from goal_mutes');
  assert.equal((await as(ian, 'select * from goal_mutes')).length, 1);

  // Not your own goal, not one you can't see, and not on someone else's behalf.
  await assert.rejects(mute(june, run), /row-level security/);
  await assert.rejects(mute(ian, secret.id), /row-level security/);
  await assert.rejects(as(ian, `insert into goal_mutes (person, goal_id) values ('${eunice}', '${run}')`), /permission denied/);
  await assert.rejects(as(null, 'select * from goal_mutes'), /permission denied/);

  // Unmuting brings the next one back.
  await as(ian, 'delete from goal_mutes');
  await as(june, `delete from entries where goal_id = '${run}'`);
  await checkIn(run);
  assert.ok((await heard(ian)).includes(run));
});

test('muted goals go last and never count as new', () => {
  const at = (id: string, week: string, muted = false) => ({
    id, muted, title: id, target: '', color: 'sky', mine: false, owner: 'June', ownerId: 'j', sharedWith: [],
    checkIns: [{ week, text: '', met: true, next: '' }],
  });
  const list = [at('muted', '2026-12-28', true), at('older', '2026-12-14'), at('new', '2026-12-21')];
  assert.deepEqual(feed(list, {}, '2026-12-28').map((g) => g.id), ['new', 'older', 'muted']);
});
