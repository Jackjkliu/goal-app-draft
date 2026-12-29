import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import type { PGlite } from '@electric-sql/pglite';
import { openWorld } from './world.ts';

const [june, ian, eve, rowan] = [1, 2, 3, 4].map((n) => '00000000-0000-4000-8000-00000000000' + n);
const [open, one] = [8, 9].map((n) => '00000000-0000-4000-8000-00000000000' + n);
let db: PGlite, as: Awaited<ReturnType<typeof openWorld>>['as'];
before(async () => ({ db, as } = await openWorld()));
after(() => db.close());

test('a goal shared with all pals reaches pals added later, until it’s turned off', async () => {
  for (const [who, name] of [[june, 'June'], [ian, 'Ian'], [eve, 'Eve'], [rowan, 'Rowan']]) {
    await db.query('insert into auth.users values ($1)', [who]);
    await db.query('insert into profiles (id, username) values ($1, $2)', [who, name]);
  }
  const [{ w }] = (await db.query<{ w: string }>("select date_trunc('week', now() at time zone 'utc')::date::text w")).rows;
  const sees = async (who: string) => (await as<{ title: string }>(who, 'select title from goals where owner <> $1', [who])).map((g) => g.title);
  const all = (who: string, yes: boolean) => as(who, 'select share_with_all($1, $2, $3)', [open, yes, w]);
  const befriend = async (who: string) => {
    const [{ t }] = await as<{ t: string }>(june, 'select create_invite() as t');
    await as(who, 'select accept_invite($1)', [t]);
  };
  await befriend(ian);
  await as(june, "insert into goals (id, title) values ($1, 'Run'), ($2, 'Secret')", [open, one]);
  await as(june, 'insert into goal_shares (goal_id, pal, from_week) values ($1, $2, $3)', [one, ian, w]);
  await assert.rejects(all(ian, true), /Not allowed/);
  await all(june, true);
  assert.deepEqual((await sees(ian)).sort(), ['Run', 'Secret']);

  // An older check-in stays private, and only the goal set to all pals is added.
  await db.query("insert into entries (goal_id, week_start, met, text) values ($1, $2::date - 7, true, 'old'), ($1, $2, true, 'new')", [open, w]);
  await befriend(eve);
  assert.deepEqual(await sees(eve), ['Run']);
  assert.deepEqual((await as<{ text: string }>(eve, 'select text from entries')).map((e) => e.text), ['new']);

  await all(june, false);
  await befriend(rowan);
  assert.deepEqual(await sees(rowan), []);
  assert.deepEqual(await sees(eve), ['Run']);
});
