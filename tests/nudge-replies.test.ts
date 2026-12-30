import { test, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import type { PGlite } from '@electric-sql/pglite';
import { openWorld } from './world.ts';
import { limitText, nudgeCards } from '../src/nudges.ts';

const id = (n: number) => '00000000-0000-4000-8000-00000000000' + n;
const [june, ian, eunice] = [1, 2, 3].map(id);
let db: PGlite, as: Awaited<ReturnType<typeof openWorld>>['as'];
before(async () => ({ db, as } = await openWorld()));
after(() => db.close());

const send = async (who: string, to: string, text: string, answering: string | null = null) =>
  (await as<{ n: string }>(who, "select send_nudge($1, $2, '', null, $3) as n", [to, text, answering]))[0].n;
const history = async (who: string, pal: string, many = 50) =>
  (await as<{ h: any[] }>(who, 'select nudge_history($1, $2) as h', [pal, many]))[0].h;
const left = async (who: string, pal: string) =>
  (await as<{ l: any }>(who, 'select nudges_left($1) as l', [pal]))[0].l;
const say = (list: any[]) => list.map((n) => n.message);

beforeEach(async () => {
  await db.exec('delete from auth.users');
  for (const [who, name] of [[june, 'June'], [ian, 'Ian'], [eunice, 'Eunice']]) {
    await db.query('insert into auth.users values ($1)', [who]);
    await db.query('insert into profiles (id, username) values ($1, $2)', [who, name]);
  }
  await db.query('insert into pals values ($1, $2), ($1, $3), ($2, $3)', [june, ian, eunice]);
});

test('replies join the first nudge, even when answering a reply', async () => {
  const first = await send(june, ian, 'Run!');
  const reply = await send(ian, june, 'Did it', first);
  await send(june, ian, 'Nice', reply);
  await send(june, ian, 'Something else');
  for (const who of [june, ian]) {
    const list = await history(who, who === june ? ian : june);
    assert.deepEqual(say(list), ['Something else', 'Nice', 'Did it', 'Run!']);
    assert.deepEqual(list.map((n) => n.thread), [null, first, first, null]);
  }
  const [notice] = (await as<{ n: any[] }>(june, 'select my_notices() as n'))[0].n.filter((n) => n.kind === 'nudge');
  assert.deepEqual([notice.message, notice.nudge, notice.thread], ['Did it', reply, first]);
});

test('you can only answer a nudge between you and that pal', async () => {
  const first = await send(june, ian, 'Just for Ian');
  await assert.rejects(send(eunice, june, 'Hi', first), /Not allowed/);
  await assert.rejects(send(june, eunice, 'Hi', first), /Not allowed/);
  await assert.rejects(send(june, ian, 'Hi', id(9)), /Not allowed/);
  assert.deepEqual(await history(eunice, june), []);
  await assert.rejects(as(ian, 'update nudges set thread = null'), /permission denied/);
});

test('older ones load with all of their replies', async () => {
  const first = await send(june, ian, 'Old');
  await send(june, ian, 'Middle');
  await db.exec("update nudges set created_at = created_at - interval '3 hours'");
  await send(ian, june, 'Late answer', first);
  assert.deepEqual(say(await history(june, ian, 1)), ['Late answer', 'Old']);
  assert.equal((await history(june, ian, 2)).length, 3);
});

test('five a day to each friend, replies included, and it says when the next opens', async () => {
  assert.deepEqual(await left(june, ian), { left: 5, next: null });
  const first = await send(ian, june, 'Hey');
  await send(june, ian, 'Hey back', first);
  assert.equal((await left(june, ian)).left, 4);
  for (let i = 0; i < 4; i++) await send(june, ian, 'More', first);
  const full = await left(june, ian);
  assert.equal(full.left, 0);
  assert.ok(+new Date(full.next) > Date.now());
  await assert.rejects(send(june, ian, 'Sixth', first), /Daily limit/);
  assert.equal((await left(june, eunice)).left, 5);
  await db.query("update nudges set created_at = created_at - interval '25 hours' where sender = $1", [june]);
  assert.equal((await left(june, ian)).left, 5);
});

test('an older app can still send, and removing a pal clears the lot', async () => {
  await as(june, "select send_nudge(pal => $1, message => 'Hi', quote => '', photo => null)", [ian]);
  await send(ian, june, 'Hello', (await history(ian, june))[0].id);
  await db.query('delete from pals where a = $1 and b = $2', [june, ian]);
  assert.deepEqual(await history(june, ian), []);
});

test('cards hold a conversation oldest first, and the busiest one leads', () => {
  const n = (key: string, thread: string | null) => ({ id: key, thread, sender: 'a', at: '', message: key, quote: '' });
  const cards = nudgeCards([n('late reply', 'old'), n('new', null), n('reply', 'old'), n('old', null)]);
  assert.deepEqual(cards.map((c) => [c.id, ...say(c.words)]), [['old', 'old', 'reply', 'late reply'], ['new', 'new']]);
});

test('the limit says how many are left, or when the next one opens', () => {
  const now = new Date(2026, 11, 29, 15, 0);
  assert.match(limitText({ left: 4, next: null }, 'Ian', now), /5 nudges a day, replies included\. 4 left for Ian\.$/);
  assert.match(limitText({ left: 0, next: new Date(2026, 11, 29, 16, 5).toISOString() }, 'Ian', now), /another at 4:05/);
  assert.match(limitText({ left: 0, next: new Date(2026, 11, 30, 9, 5).toISOString() }, 'Ian', now), /another tomorrow at 9:05/);
});
