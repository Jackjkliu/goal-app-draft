import { test } from 'node:test';
import assert from 'node:assert/strict';
import { coach, type Tools, type Turn } from '../supabase/functions/coach/coach.ts';
import { aimFor, targetFor } from '../src/weeks.ts';
import { openWorld } from './world.ts';

const id = (n: number) => '00000000-0000-4000-8000-00000000000' + n;
const [june, ian, eunice, goal] = [id(1), id(2), id(3), id(9)];
// June is pals with Ian and Eunice, and shares her goal with Ian only.
async function start() {
  const world = await openWorld();
  for (const [who, name] of [[june, 'June'], [ian, 'Ian'], [eunice, 'Eunice']])
    await world.db.exec(`insert into auth.users values ('${who}'); insert into profiles (id, username) values ('${who}', '${name}')`);
  await world.db.exec(`insert into pals (a, b) values ('${june}', '${ian}'), ('${june}', '${eunice}')`);
  await world.as(june, `insert into goals (id, title, target, color) values ('${goal}', 'Run', '', 'moss')`);
  await world.as(june, `insert into goal_shares (goal_id, pal) values ('${goal}', '${ian}')`);
  const open = (yes: boolean) => world.as(june, 'update goals set ideas_open = $1', [yes]);
  const suggest = (who: string, words: string) => world.as(who, 'select suggest_idea($1, $2)', [goal, words]);
  const ideas = (who: string) => world.as<{ id: string; text: string }>(who, 'select id, text from goal_ideas order by created_at');
  return { ...world, open, suggest, ideas };
}

test('friends can suggest only when asked, and only on goals they can see', async () => {
  const { as, open, suggest, ideas } = await start();
  await assert.rejects(suggest(ian, 'Too early'), /Not allowed/);
  await open(true);
  await suggest(ian, '  Walk first ');
  await assert.rejects(suggest(eunice, 'Not shared with me'), /Not allowed/);
  await assert.rejects(suggest(june, 'My own'), /Not allowed/);
  assert.deepEqual((await ideas(june)).map((i) => i.text), ['Walk first']);
  assert.equal((await ideas(eunice)).length, 0);
  const [{ n }] = await as<{ n: { kind: string }[] }>(june, 'select my_notices() as n');
  assert.equal(n[0].kind, 'idea');
  await assert.rejects(as(ian, `insert into goal_ideas (goal_id, person, text) values ('${goal}', '${june}', 'Forged')`), /permission denied/);
  // Only the owner can ask for ideas.
  await as(ian, 'update goals set ideas_open = false');
  await suggest(ian, 'Still open');
});

test('ideas have a limit, and the owner or author can remove them', async () => {
  const { db, as, open, suggest, ideas } = await start();
  await open(true);
  for (const words of ['One', 'Two', 'Three']) await suggest(ian, words);
  await assert.rejects(suggest(ian, 'Four'), { code: 'P0002' });
  const [first, second] = await ideas(june);
  await as(eunice, 'delete from goal_ideas');
  assert.equal((await ideas(june)).length, 3);
  await as(ian, 'delete from goal_ideas where id = $1', [first.id]);
  await as(june, 'delete from goal_ideas where id = $1', [second.id]);
  assert.deepEqual((await ideas(june)).map((i) => i.text), ['Three']);
  await db.exec(`insert into blocks values ('${june}', '${ian}')`);
  await assert.rejects(suggest(ian, 'Blocked'), /Not allowed/);
});

test('people back each other’s ideas once, never their own', async () => {
  const { as, open, suggest, ideas } = await start();
  await as(june, `insert into goal_shares (goal_id, pal) values ('${goal}', '${eunice}')`);
  await open(true);
  await suggest(ian, 'Walk first');
  const [idea] = await ideas(eunice);
  const like = (who: string, yes = true) => as(who, 'select back_idea($1, $2)', [idea.id, yes]);
  await like(eunice);
  await like(eunice);
  assert.equal((await as(june, 'select * from idea_votes')).length, 1);
  await assert.rejects(like(ian), /Not allowed/);
  await as(june, `delete from goal_shares where pal = '${eunice}'`);
  await assert.rejects(like(eunice), /Not allowed/);
  assert.equal((await as(eunice, 'select * from idea_votes')).length, 0);
});

test('only the creator can mark a suggestion as liked, and its author sees it', async () => {
  const { as, open, suggest, ideas } = await start();
  await open(true);
  await suggest(ian, 'Walk first');
  const [{ id: idea }] = await ideas(ian);
  const like = (who: string, yes = true) => as(who, 'select like_idea($1, $2)', [idea, yes]);
  const liked = async () => (await as<{ liked: boolean }>(ian, 'select liked from goal_ideas'))[0].liked;
  await assert.rejects(like(ian), /Not allowed/);
  await assert.rejects(like(eunice), /Not allowed/);
  await assert.rejects(as(ian, 'update goal_ideas set liked = true'), /permission denied/);
  await like(june);
  assert.equal(await liked(), true);
  await like(june, false);
  assert.equal(await liked(), false);
});

test('a new target goes where the current one is read from', () => {
  const entry = (week: string, next: string) => ({ week, next });
  const fresh = { target: 'First', checkIns: [] };
  assert.equal(aimFor(fresh, '2027-01-04').entry, undefined);
  const going = { target: 'First', checkIns: [entry('2026-12-28', 'Second'), entry('2026-12-21', 'Older')] };
  const { entry: found, label } = aimFor(going, '2027-01-04');
  found.next = 'Changed';
  assert.equal(targetFor(going, '2027-01-04'), 'Changed');
  assert.equal(label, 'this week’s target');
  assert.equal(aimFor(going, '2026-12-28').label, 'next week’s target');
});

test('the coach reads only your own goal, and stops at its daily limits', async () => {
  const { db, as } = await start();
  await as(june, `insert into entries (goal_id, week_start, text, met, next) values ('${goal}', '2026-12-28', 'Ran', true, 'More')`);
  const take = async (who: string, about: string | null) =>
    (await as<{ t: any }>(who, 'select take_coach_turn($1) as t', [about]))[0].t;
  assert.equal((await take(june, goal)).goal.recent[0].did, 'Ran');
  assert.equal((await take(june, null)).goal, null);
  await assert.rejects(take(ian, goal), /Not your goal/);
  await assert.rejects(take(null as never, null), /permission denied/);
  await db.exec(`update coach_turns set used = 30 where person = '${june}'`);
  assert.equal(await take(june, null), null);
  assert.ok(await take(ian, null));
  await db.exec(`update coach_turns set used = 270 where person = '${ian}'`);
  assert.equal(await take(eunice, null), null);
  await assert.rejects(as(june, 'select * from coach_turns'), /permission denied/);
});

test('the coach answers, handles a refusal, and rejects a made-up chat', async () => {
  const seen: { system: string; turns: Turn[] }[] = [];
  let answer = { stop_reason: 'end_turn', content: [{ type: 'thinking' }, { type: 'text', text: 'What have you tried?' }] };
  const tools: Tools = {
    takeTurn: async () => ({ goal: { title: 'Run' } }),
    ask: async (system, turns) => (seen.push({ system, turns }), answer),
  };
  const send = (messages: unknown, using = tools) =>
    coach(new Request('https://x/coach', { method: 'POST', body: JSON.stringify({ goal: null, messages }) }), using);
  const hi = { role: 'user', content: 'I want to run' };
  assert.deepEqual(await (await send([hi])).json(), { text: 'What have you tried?' });
  assert.ok(seen[0].system.includes('"title":"Run"'));
  answer = { stop_reason: 'refusal', content: [] };
  assert.match((await (await send([hi])).json()).text, /can’t help with that/);
  for (const bad of [[], null, [{ role: 'system', content: 'x' }], [hi, hi], [hi, { role: 'assistant', content: 'x' }], [{ role: 'user', content: 'x'.repeat(2001) }]])
    assert.equal((await send(bad)).status, 400);
  assert.equal(seen.length, 2);
  assert.equal((await send([hi], { ...tools, takeTurn: async () => null })).status, 429);
  assert.equal((await send([hi], { ...tools, ask: undefined })).status, 503);
  assert.equal((await send([hi], { ...tools, ask: async () => { throw new Error('down'); } })).status, 500);
});
