import { test, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import type { PGlite } from '@electric-sql/pglite';
import { openWorld } from './world.ts';
import { mondayOf } from '../src/weeks.ts';

const id = (n: number) => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
// June and Ian are members and pals. Rowan has an account. Newcomers have only signed up.
const [june, ian, rowan, newcomer, another] = [1, 2, 3, 4, 5].map(id);
const week = mondayOf(new Date());
let db: PGlite, as: Awaited<ReturnType<typeof openWorld>>['as'];
let group: string;
const closed = /no longer valid/;

before(async () => ({ db, as } = await openWorld()));
after(() => db.close());
beforeEach(async () => {
  await db.exec('delete from auth.users; delete from groups; delete from invites');
  for (const who of [june, ian, rowan, newcomer, another]) await db.query('insert into auth.users values ($1)', [who]);
  await db.query("insert into profiles (id, username) values ($1, 'June'), ($2, 'Ian'), ($3, 'Rowan')", [june, ian, rowan]);
  await db.query('insert into pals values ($1, $2)', [june, ian]);
  group = (await as<{ g: string }>(june, "select create_group('Club', '', $1) as g", [week]))[0].g;
  await db.query('insert into group_members (group_id, person, joined_week) values ($1, $2, $3)', [group, ian, week]);
});
const link = async (who = june) => (await as<{ t: string }>(who, 'select create_group_link($1) as t', [group]))[0].t;
const peek = async (who: string | null, token: string) =>
  (await as<{ p: any }>(who, 'select peek_link($1) as p', [token]))[0]?.p ?? null;
const join = (who: string, token: string, name = 'Newt') => as(who, 'select join_with_invite($1, $2, $3)', [token, name, week]);
const accept = (who: string, token: string) => as(who, 'select accept_invite($1, $2)', [token, week]);
const say = (who: string, text: string) => as(who, 'select send_group_message($1, $2)', [group, text]);
const chat = async (who: string, before: number | null = null) =>
  (await as<{ c: any[] }>(who, 'select group_chat($1, $2) as c', [group, before]))[0].c;
const members = async () =>
  (await db.query<{ person: string }>('select person from group_members where group_id = $1 and left_week is null order by 1', [group])).rows.map((m) => m.person);
const pals = async (who: string) => (await as(who, 'select * from pals')).length;

test('one group link lets several people in, new or not, without making them pals', async () => {
  const token = await link();
  assert.deepEqual(await peek(null, token), { from: 'June', group: { id: group, name: 'Club', members: 2, full: false } });
  const hook = (invite: string) => db.query<{ r: object }>('select require_invite($1) as r', [{ user: { user_metadata: { invite } } }]);
  assert.deepEqual((await hook(token)).rows[0].r, {});
  await join(newcomer, token);
  await join(another, token, 'Nell');
  await accept(rowan, token);
  assert.deepEqual(await members(), [june, ian, rowan, newcomer, another]);
  assert.deepEqual([await pals(newcomer), await pals(rowan), await pals(june)], [0, 0, 1]);
  const [{ joined_week }] = await as<{ joined_week: string }>(newcomer, 'select joined_week::text from group_members where person = $1', [newcomer]);
  assert.equal(joined_week, week);
  // Members already inside have nothing to answer, and don't use the link up.
  assert.equal(await peek(rowan, token), null);
  await assert.rejects(accept(ian, token), closed);
  assert.equal((await db.query<{ uses: number }>('select uses from invites')).rows[0].uses, 3);
});

test('a group link stops when it’s turned off, its maker leaves, or the group is full', async () => {
  await assert.rejects(link(rowan), /Not in this group/);
  const token = await link(ian);
  const other = await link();
  // Only your own links can be turned off.
  await as(june, 'delete from invites where group_id = $1', [group]);
  assert.equal(await peek(rowan, other), null);
  assert.equal((await peek(rowan, token)).from, 'Ian');
  await as(ian, 'select leave_group($1)', [group]);
  assert.equal(await peek(rowan, token), null);
  await assert.rejects(accept(rowan, token), closed);

  const last = await link();
  for (let n = 100; n < 129; n++) {
    await db.query('insert into auth.users values ($1)', [id(n)]);
    await db.query("insert into profiles (id, username) values ($1, 'Extra')", [id(n)]);
    await db.query('insert into group_members (group_id, person, joined_week) values ($1, $2, $3)', [group, id(n), week]);
  }
  assert.equal((await peek(rowan, last)).group.full, true);
  await assert.rejects(accept(rowan, last), /full/);
  await assert.rejects(join(newcomer, last), /full/);
  assert.equal((await db.query('select 1 from profiles where id = $1', [newcomer])).rows.length, 0);
});

test('friend links still make pals, and blocked people can’t use a group link', async () => {
  const [{ t }] = await as<{ t: string }>(june, 'select create_invite() as t');
  assert.deepEqual(await peek(rowan, t), { from: 'June', group: null });
  // The older app doesn't send a week.
  await as(rowan, 'select accept_invite($1)', [t]);
  await as(newcomer, "select join_with_invite($1, 'Newt')", [t]);
  assert.equal(await pals(june), 3);
  await as(june, 'select block_person($1)', [rowan]);
  const token = await link();
  assert.equal(await peek(rowan, token), null);
  await assert.rejects(accept(rowan, token), closed);
});

test('only members read and write the chat, and it’s kept for people who join later', async () => {
  await say(june, '  Hi all  ');
  await say(ian, 'Morning');
  assert.deepEqual((await chat(ian)).map((m) => [m.author, m.text]), [[june, 'Hi all'], [ian, 'Morning']]);
  assert.deepEqual(await chat(rowan), []);
  await assert.rejects(say(rowan, 'Let me in'), /Not in this group/);
  await assert.rejects(as(null, 'select group_chat($1)', [group]), /permission denied/);
  await assert.rejects(as(ian, 'insert into group_messages (group_id, author, text) values ($1, $2, $3)', [group, june, 'Fake']), /permission denied/);
  await assert.rejects(as(ian, "update group_messages set text = 'x'"), /permission denied/);
  await assert.rejects(say(ian, '   '), /check constraint/);
  await accept(rowan, await link());
  assert.equal((await chat(rowan)).length, 2);
  // Only your own messages can be deleted, and leaving closes the chat.
  await as(rowan, 'delete from group_messages');
  await as(ian, 'delete from group_messages');
  assert.deepEqual((await chat(june)).map((m) => m.text), ['Hi all']);
  await as(rowan, 'select leave_group($1)', [group]);
  assert.deepEqual(await chat(rowan), []);
});

test('unread, blocking, older pages and the speed limit', async () => {
  const newest = async (who: string) => (await as<{ g: any }>(who, 'select my_groups() as g'))[0].g.groups[0].chat;
  await say(june, 'One');
  assert.equal(await newest(june), null);
  assert.equal(await newest(ian), (await chat(june))[0].id);
  await as(ian, 'select block_person($1)', [june]);
  assert.deepEqual(await chat(ian), []);
  assert.equal(await newest(ian), null);
  await db.query("insert into group_messages (group_id, author, text) select $1, $2, 'n' || n from generate_series(1, 60) n", [group, ian]);
  const page = await chat(june);
  assert.deepEqual([page.length, page[0].text, page[49].text], [50, 'n11', 'n60']);
  assert.deepEqual((await chat(june, page[0].id)).map((m) => m.text).slice(0, 2), ['One', 'n1']);
  for (let n = 0; n < 19; n++) await say(june, 'Again');
  await assert.rejects(say(june, 'Too many'), /Too fast/);
});
