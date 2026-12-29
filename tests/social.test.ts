import { test, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import type { PGlite } from '@electric-sql/pglite';
import { openWorld } from './world.ts';
import { mondayOf } from '../src/weeks.ts';

const id = (n: number) => '00000000-0000-4000-8000-00000000000' + n;
// June is pals with Ian and Eunice. Ian and Eunice don't know each other. Rowan knows nobody.
const [june, ian, eunice, rowan] = [1, 2, 3, 4].map(id);
const [run, garden] = [id(8), id(9)];
const week = mondayOf(new Date());
const back = (n: number) => new Date(Date.parse(week) - n * 604_800_000).toISOString().slice(0, 10);
let db: PGlite, as: Awaited<ReturnType<typeof openWorld>>['as'];
let group: string;
const no = /Not allowed|Not in this group|Not a pal|permission denied|row-level security/;

before(async () => ({ db, as } = await openWorld()));
after(() => db.close());
const groups = async (who: string) => (await as<{ g: any }>(who, 'select my_groups() as g'))[0].g;
const notices = async (who: string) => (await as<{ n: any[] }>(who, 'select my_notices() as n'))[0].n;
const kinds = async (who: string) => (await notices(who)).map((n) => n.kind);
const answer = (who: string, yes = true) => as(who, 'select answer_group_invite($1, $2, $3)', [group, yes, week]);
const choose = (who: string, goal: string | null) => as(who, 'select set_group_goal($1, $2, $3)', [group, goal, week]);
const checkIn = (who: string, goal: string, w = week, met = true) =>
  as(who, "insert into entries (goal_id, week_start, met, text) values ($1, $2, $3, 'secret words')", [goal, w, met]);
const react = (who: string, owner: string, kind: string | null, w = week) =>
  as(who, 'select react_in_group($1, $2, $3, $4)', [group, owner, w, kind]);
const vote = (who: string, candidate: string, w = week) =>
  as(who, 'select vote_in_group($1, $2, $3)', [group, candidate, w]);
const titles = async (who: string) => (await as<{ title: string }>(who, 'select title from goals order by 1')).map((g) => g.title);
const nudge = (who: string, to: string, text = 'Go!') => as(who, "select send_nudge($1, $2, '')", [to, text]);

beforeEach(async () => {
  await db.exec('delete from auth.users; delete from groups; delete from storage.objects');
  for (const [who, name] of [[june, 'June'], [ian, 'Ian'], [eunice, 'Eunice'], [rowan, 'Rowan']]) {
    await db.query('insert into auth.users values ($1)', [who]);
    await db.query('insert into profiles (id, username) values ($1, $2)', [who, name]);
  }
  await db.query('insert into pals values ($1, $2), ($1, $3)', [june, ian, eunice]);
  await as(june, "insert into goals (id, title) values ($1, 'Run')", [run]);
  await as(ian, "insert into goals (id, title) values ($1, 'Garden')", [garden]);
  group = (await as<{ g: string }>(june, "select create_group('Small Steps', 'Pancakes', $1) as g", [week]))[0].g;
  for (const pal of [ian, eunice]) await as(june, 'select invite_to_group($1, $2)', [group, pal]);
});

test('an invited pal sees the group’s name, and nothing inside until they accept', async () => {
  const before = await groups(ian);
  assert.deepEqual(before.groups, []);
  assert.deepEqual(before.invites, [{ id: group, name: 'Small Steps', description: '', color: 'moss', photo: null, fade: true, from: 'June', members: 1 }]);
  assert.equal((await as(ian, 'select * from group_members')).length, 0);
  await answer(ian);
  assert.equal((await groups(ian)).groups[0].members.length, 2);
  await answer(eunice, false);
  assert.deepEqual(await groups(eunice), { groups: [], invites: [] });
  await assert.rejects(answer(eunice), /no longer open/);
});

test('members can invite only their own pals, and outsiders see nothing', async () => {
  await assert.rejects(as(june, 'select invite_to_group($1, $2)', [group, rowan]), no);
  await assert.rejects(as(rowan, 'select invite_to_group($1, $2)', [group, june]), no);
  await assert.rejects(answer(rowan), /no longer open/);
  assert.deepEqual(await groups(rowan), { groups: [], invites: [] });
  for (const table of ['groups', 'group_members', 'group_invites', 'group_marks', 'group_reactions', 'group_votes']) {
    assert.equal((await as(rowan, 'select * from ' + table)).length, 0, table);
    await assert.rejects(as(null, 'select * from ' + table), /permission denied/);
    await assert.rejects(as(june, 'delete from ' + table), /permission denied/);
  }
  await assert.rejects(as(null, 'select my_groups()'), /permission denied/);
});

test('members see each other’s chosen goal from this week on, and no other goals', async () => {
  await answer(ian);
  await answer(eunice);
  await as(ian, "insert into goals (title) values ('Private')");
  await checkIn(ian, garden, back(1));
  assert.deepEqual(await titles(eunice), []);
  await choose(ian, garden);
  await checkIn(ian, garden);
  assert.deepEqual(await titles(eunice), ['Garden']);
  assert.equal((await as(eunice, 'select 1 from entries')).length, 1);
  // Names show inside the group, but it doesn't make them pals.
  assert.equal((await as(eunice, 'select 1 from profiles where id = $1', [ian])).length, 1);
  assert.equal((await as(eunice, 'select 1 from pals')).length, 1);
  await assert.rejects(nudge(eunice, ian), no);
  await assert.rejects(choose(eunice, garden), no);
});

test('taking a goal out hides its check-ins but keeps the points', async () => {
  await answer(ian);
  await choose(ian, garden);
  await checkIn(ian, garden);
  await choose(ian, null);
  assert.deepEqual(await titles(june), ['Run']);
  assert.equal((await as(june, 'select 1 from entries')).length, 0);
  const [{ marks }] = (await groups(june)).groups;
  assert.deepEqual(marks.map((m: any) => [m.person, m.met]), [[ian, true]]);
  await choose(ian, garden);
  await as(ian, 'delete from goals where id = $1', [garden]);
  assert.equal((await groups(june)).groups[0].marks.length, 1);
});

test('choosing a goal counts a check-in already made this week, but never an old week', async () => {
  await checkIn(june, run, back(1));
  await checkIn(june, run);
  await choose(june, run);
  await checkIn(june, run, back(2));
  assert.deepEqual((await groups(june)).groups[0].marks.map((m: any) => m.week), [week]);
});

test('reactions: not on yourself, not from outside, and one each', async () => {
  await answer(ian);
  await choose(ian, garden);
  await checkIn(ian, garden);
  await assert.rejects(react(ian, ian, 'upvote'), no);
  await assert.rejects(react(eunice, ian, 'upvote'), no);
  await assert.rejects(react(june, ian, 'nonsense'), /check constraint/);
  await react(june, ian, 'upvote');
  await react(june, ian, 'needs more proof');
  assert.deepEqual((await groups(ian)).groups[0].reactions.map((r: any) => r.kind), ['needs more proof']);
  await react(june, ian, null);
  assert.deepEqual((await groups(ian)).groups[0].reactions, []);
  await assert.rejects(react(june, ian, 'upvote', back(3)), no);
});

test('switching goals mid-week drops the proof given for the old one', async () => {
  await answer(ian);
  await choose(ian, garden);
  await checkIn(ian, garden);
  await react(june, ian, 'upvote');
  const [{ id: other }] = await as<{ id: string }>(ian, "insert into goals (title) values ('Read') returning id");
  await choose(ian, other);
  await checkIn(ian, other);
  const [{ marks, reactions }] = (await groups(june)).groups;
  assert.equal(marks.length, 1);
  assert.deepEqual(reactions, []);
});

test('voting needs three members, a check-in, and someone else', async () => {
  await answer(ian);
  await choose(ian, garden);
  await checkIn(ian, garden);
  await assert.rejects(vote(june, ian), no);
  await answer(eunice);
  await assert.rejects(vote(ian, ian), no);
  await assert.rejects(vote(june, eunice), /foreign key/);
  await assert.rejects(vote(june, ian, back(1)), no);
  await vote(june, ian);
  await vote(june, ian);
  await vote(eunice, ian);
  const seen = (await groups(ian)).groups[0];
  assert.deepEqual(seen.votes, [{ week, person: ian, votes: 2 }]);
  // Totals only: Ian can't find out who voted.
  assert.deepEqual(seen.myVotes, []);
  assert.equal((await as(ian, 'select * from group_votes')).length, 0);
});

test('leaving closes the group both ways, and the last one out deletes it', async () => {
  await answer(ian);
  await choose(june, run);
  await choose(ian, garden);
  await as(ian, 'select leave_group($1)', [group]);
  assert.deepEqual(await titles(ian), ['Garden']);
  assert.deepEqual(await titles(june), ['Run']);
  assert.deepEqual((await groups(ian)).groups, []);
  await as(june, 'select invite_to_group($1, $2)', [group, ian]);
  await answer(ian);
  assert.equal((await groups(ian)).groups.length, 1);
  await as(ian, 'select leave_group($1)', [group]);
  await as(june, 'select delete_account()');
  assert.equal((await db.query('select 1 from groups')).rows.length, 0);
});

test('nudges reach that pal only, up to five a day', async () => {
  await nudge(june, ian);
  await assert.rejects(nudge(rowan, june), no);
  await assert.rejects(nudge(june, ian, '  '), /Nothing to send/);
  await assert.rejects(as(june, 'insert into nudges (sender, recipient) values ($1, $2)', [ian, june]), no);
  const [first] = await notices(ian);
  assert.deepEqual([first.kind, first.name, first.message, first.read], ['nudge', 'June', 'Go!', false]);
  assert.equal((await as(eunice, 'select * from nudges')).length, 0);
  // Both can look back at it. Its time is how the app matches it to the notice.
  for (const who of [june, ian])
    assert.equal((await as(who, 'select * from nudges where created_at = $1', [first.at])).length, 1);
  await as(ian, 'select clear_notices($1, false)', [first.id]);
  assert.equal((await as(ian, 'select * from nudges')).length, 1);
  for (let i = 0; i < 4; i++) await nudge(june, ian);
  await assert.rejects(nudge(june, ian), /Daily limit/);
  await nudge(june, eunice);
});

test('notices say what happened, and go when it’s no longer yours to see', async () => {
  assert.deepEqual(await kinds(ian), ['group_invite']);
  await answer(ian);
  assert.deepEqual(await kinds(june), ['group_join']);
  await as(june, 'insert into goal_shares (goal_id, pal) values ($1, $2)', [run, ian]);
  await choose(june, run);
  await checkIn(june, run);
  // Shared twice over (pal and group), told once.
  assert.deepEqual(await kinds(ian), ['check_in', 'shared', 'group_invite']);
  assert.ok(!JSON.stringify(await notices(ian)).includes('secret words'));
  await as(ian, 'update notices set read = true');
  assert.ok((await notices(ian)).every((n) => n.read));
  assert.ok((await notices(june)).every((n) => !n.read));
  await choose(june, null);
  await as(june, 'delete from goal_shares');
  assert.deepEqual(await kinds(ian), ['group_invite']);
  await assert.rejects(as(ian, "insert into notices (person, actor, kind) values ($1, $2, 'pal')", [june, ian]), no);
});

test('removing a pal ends nudges, notices and open group invites', async () => {
  await nudge(june, ian);
  await as(ian, 'delete from pals');
  assert.deepEqual(await notices(ian), []);
  assert.deepEqual((await groups(ian)).invites, []);
  assert.equal((await as(june, 'select * from nudges')).length, 0);
  await assert.rejects(nudge(june, ian), no);
});

test('a photo opens only for people who can see what it’s on', async () => {
  const file = (who: string, n = 1) => `${who}/00000000-0000-4000-8000-0000000000a${n}.jpg`;
  const add = (who: string, name: string) => as(who, "insert into storage.objects values ('photos', $1)", [name]);
  const sees = async (who: string) => (await as(who, 'select name from storage.objects')).length;
  await assert.rejects(add(ian, file(june)), no);
  await assert.rejects(add(june, june + '/../x.jpg'), no);
  await assert.rejects(add(null as never, file(june)), no);
  await add(june, file(june));
  assert.deepEqual([await sees(june), await sees(ian)], [1, 0]);
  await as(june, 'insert into entries (goal_id, week_start, met, photo) values ($1, $2, true, $3)', [run, week, file(june)]);
  assert.equal(await sees(ian), 0);
  await as(june, 'insert into goal_shares (goal_id, pal, from_week) values ($1, $2, $3)', [run, ian, week]);
  assert.deepEqual([await sees(ian), await sees(eunice), await sees(rowan)], [1, 0, 0]);
  // Pointing your own rows at it doesn't keep it open.
  for (const sql of ['update goals set photo = $1', 'update profiles set avatar = $1 where id = auth.uid()'])
    await assert.rejects(as(ian, sql, [file(june)]), /check constraint/);
  await assert.rejects(as(ian, 'insert into entries (goal_id, week_start, met, photo) values ($1, $2, true, $3)', [garden, week, file(june)]), /Not your photo/);
  await assert.rejects(as(ian, "select send_nudge($1, '', '', $2)", [june, file(june)]), /check constraint/);
  await as(ian, 'delete from storage.objects');
  assert.equal(await sees(june), 1);
  await as(june, 'delete from goal_shares');
  assert.equal(await sees(ian), 0);
  await as(june, 'update profiles set avatar = $1 where id = auth.uid()', [file(june)]);
  assert.deepEqual([await sees(ian), await sees(rowan)], [1, 0]);
});

test('pals see a cropped picture, never the full photo behind it', async () => {
  const crop = '11111111-1111-1111-1111-111111111111', full = '22222222-2222-2222-2222-222222222222';
  const file = (id: string) => june + '/' + id + '.jpg';
  await as(june, "insert into storage.objects values ('photos', $1), ('photos', $2)", [file(crop), file(full)]);
  const save = (who: string, avatar: string | null, edits: object) =>
    as(who, 'select save_profile($1, $2, null, $3)', ['Juno', avatar, edits]);
  await save(june, file(crop), { avatar: { path: file(full), crop: { x: 0 } } });
  assert.equal((await as(june, 'select * from photo_edits')).length, 1);
  assert.equal((await as(ian, 'select * from photo_edits')).length, 0);
  assert.deepEqual(await as(ian, "select name from storage.objects where name like $1", [june + '/%']), [{ name: file(crop) }]);
  await assert.rejects(save(ian, file(crop), {}));
  await assert.rejects(as(ian, 'insert into photo_edits values ($1, $2)', [june, {}]));
  // Clearing it saves over the old one.
  await save(june, null, {});
  assert.deepEqual(await as(june, 'select edits from photo_edits'), [{ edits: {} }]);
});

const people = async (who: string) => (await as<{ p: any }>(who, 'select my_people() as p'))[0].p;
const ask = (who: string, other: string) => as(who, 'select ask_pal($1)', [other]);
const reply = (who: string, other: string, yes: boolean) => as(who, 'select answer_pal_request($1, $2)', [other, yes]);
const block = (who: string, other: string) => as(who, 'select block_person($1)', [other]);
const palsOf = async (who: string) => (await as(who, 'select * from pals')).length;

test('people in the same group can ask to be pals', async () => {
  await assert.rejects(ask(ian, eunice), no);
  await answer(ian);
  await answer(eunice);
  await assert.rejects(ask(rowan, ian), no);
  await ask(ian, eunice);
  await ask(ian, eunice);
  assert.deepEqual((await people(eunice)).requests, [{ id: ian, name: 'Ian' }]);
  assert.deepEqual((await people(ian)).asked, [eunice]);
  assert.equal((await kinds(eunice)).filter((k) => k === 'pal_request').length, 1);
  // The person who asked can't answer for them.
  await assert.rejects(reply(ian, eunice, true), /no longer open/);
  assert.equal(await palsOf(eunice), 1);
  await reply(eunice, ian, true);
  assert.equal(await palsOf(eunice), 2);
  assert.deepEqual(await people(eunice), { asked: [], blocked: [], requests: [] });
  assert.equal((await kinds(eunice)).includes('pal_request'), false);
});

test('a no is final and private, but the other person can still ask', async () => {
  await answer(ian);
  await answer(eunice);
  await ask(ian, eunice);
  await reply(eunice, ian, false);
  await ask(ian, eunice);
  assert.deepEqual((await people(eunice)).requests, []);
  assert.equal((await kinds(eunice)).includes('pal_request'), false);
  assert.deepEqual((await people(ian)).asked, [eunice]);
  await ask(eunice, ian);
  assert.equal(await palsOf(ian), 2);
});

test('blocking ends contact and refuses every way back', async () => {
  await assert.rejects(block(june, rowan), no);
  await answer(ian);
  await nudge(ian, june);
  await block(june, ian);
  assert.equal(await palsOf(ian), 0);
  assert.equal((await kinds(june)).includes('nudge'), false);
  assert.deepEqual((await people(june)).blocked, [{ id: ian, name: 'Ian' }]);
  assert.deepEqual((await people(ian)).blocked, []);
  await assert.rejects(ask(june, ian), no);
  // Ian isn't told. His request looks sent and never arrives.
  await ask(ian, june);
  assert.deepEqual((await people(june)).requests, []);
  const link = (await as<{ t: string }>(june, 'select create_invite() as t'))[0].t;
  await assert.rejects(as(ian, 'select accept_invite($1)', [link]), /no longer valid/);
  await as(june, 'select unblock_person($1)', [ian]);
  await as(ian, 'select accept_invite($1)', [link]);
  assert.equal(await palsOf(ian), 1);
});

test('reports can be sent about people you know, and read by nobody in the app', async () => {
  const report = (who: string, about: string, text = 'Rude') => as(who, 'select report_person($1, $2)', [about, text]);
  await report(june, ian);
  await assert.rejects(report(june, rowan), no);
  await assert.rejects(report(june, ian, ' '), /check constraint/);
  for (let i = 0; i < 9; i++) await report(june, ian);
  await assert.rejects(report(june, ian), /Daily limit/);
  for (const table of ['reports', 'blocks', 'pal_requests'])
    for (const who of [june, ian]) await assert.rejects(as(who, 'select * from ' + table), /permission denied/);
  await assert.rejects(as(null, 'select my_people()'), /permission denied/);
});

test('pals can react to a goal shared with them, and nobody else can', async () => {
  const like = (who: string, kind: string | null, w = week) => as(who, 'select react_to_check_in($1, $2, $3)', [run, w, kind]);
  const seen = async (who: string) => (await as(who, 'select person, kind from entry_reactions'));
  await checkIn(june, run);
  await checkIn(june, run, back(1));
  await assert.rejects(like(ian, 'upvote'), no);
  await as(june, 'insert into goal_shares (goal_id, pal, from_week) values ($1, $2, $3)', [run, ian, week]);
  await like(ian, 'upvote');
  await like(ian, 'needs more proof');
  assert.deepEqual(await seen(june), [{ person: ian, kind: 'needs more proof' }]);
  assert.deepEqual(await seen(eunice), []);
  await assert.rejects(like(ian, 'upvote', back(1)), no);
  await assert.rejects(like(june, 'upvote'), no);
  await assert.rejects(like(ian, 'downvote'), /check constraint/);
  await assert.rejects(as(ian, 'insert into entry_reactions values ($1, $2, $3, $4)', [run, week, ian, 'upvote']), no);
  await as(june, 'delete from goal_shares');
  assert.deepEqual(await seen(june), []);
});

test('a deleted goal’s weeks stay with the streak it counted toward', async () => {
  const weeks = async () => as(june, 'select week_start::text as w, was_shared as s, was_private as p from active_weeks order by 1 desc');
  await checkIn(june, run);
  assert.deepEqual(await weeks(), [{ w: week, s: false, p: false }]);
  await as(june, 'insert into goal_shares (goal_id, pal, from_week) values ($1, $2, $3)', [run, ian, week]);
  await as(june, "insert into goals (id, title) values ($1, 'Diary')", [id(7)]);
  await checkIn(june, id(7), back(1));
  await as(june, 'delete from goals');
  assert.deepEqual(await weeks(), [{ w: week, s: true, p: false }, { w: back(1), s: false, p: true }]);
  // Deleting the whole account still works with that rule in place.
  await as(ian, 'select delete_account()');
  await as(june, 'select delete_account()');
  assert.equal((await db.query('select * from active_weeks')).rows.length, 0);
});

test('reached targets are kept when their goal is deleted', async () => {
  const kept = async () => (await as<{ n: number }>(june, 'select coalesce(sum(reached), 0)::int as n from active_weeks'))[0].n;
  await checkIn(june, run);
  await as(june, "insert into goals (id, title) values ($1, 'Diary')", [id(7)]);
  for (const [n, met] of [[0, true], [1, false], [2, true]] as const)
    await as(june, 'insert into entries (goal_id, week_start, met) values ($1, $2, $3)', [id(7), back(n), met]);
  // Goals that still exist are counted from their check-ins.
  assert.equal(await kept(), 0);
  await as(june, 'delete from goals where id = $1', [id(7)]);
  assert.equal(await kept(), 2);
  await assert.rejects(as(june, 'update active_weeks set reached = 99'), no);
});

test('members share a group’s look, and nobody can borrow a photo to open it', async () => {
  const mine = (who: string, n: number) => `${who}/${id(n)}.jpg`;
  const look = (who: string, more: string) => as(who, `select edit_group($1, 'Small Steps', 'Pancakes'${more})`, [group]);
  const fade = async () => (await groups(june)).groups[0].fade;
  const opens = async (who: string, file: string) =>
    (await as<{ ok: boolean }>(who, 'select private.photo_shown_to_me($1) as ok', [file]))[0].ok;
  const now = async () =>
    (await as<Record<string, string | null>>(june, 'select description, color, photo from groups'))[0];
  await look(june, `, 'Tiny wins', '#123456', '${mine(june, 8)}'`);
  // Eunice is invited, so she sees it. The older app leaves the look alone.
  assert.equal(await opens(eunice, mine(june, 8)), true);
  await as(ian, 'select answer_group_invite($1, true, $2)', [group, week]);
  await look(ian, '');
  assert.deepEqual(await now(), { description: 'Tiny wins', color: '#123456', photo: mine(june, 8) });
  // The fade can be turned off, and stays off when the older app saves.
  assert.equal(await fade(), true);
  await look(ian, ', fade => false');
  await look(ian, '');
  assert.equal(await fade(), false);
  // Ian can keep June's photo, but not point at another of her files.
  await look(ian, `, 'Small wins', 'sky', '${mine(june, 8)}'`);
  await assert.rejects(look(ian, `, '', 'sky', '${mine(june, 9)}'`), /Not your photo/);
  await assert.rejects(
    as(ian, "select create_group('Mine', '', $1, photo => $2)", [week, mine(june, 9)]),
    /Not your photo/,
  );
  await look(ian, ", '', 'sky', ''");
  assert.deepEqual(await now(), { description: '', color: 'sky', photo: null });
  assert.equal(await opens(eunice, mine(june, 8)), false);
  await as(eunice, 'select answer_group_invite($1, false, $2)', [group, week]);
  await assert.rejects(look(eunice, ''), /Not in this group/);
});

test('one goal can count in several groups, and deleting it keeps the points in each', async () => {
  const [{ g: other }] = await as<{ g: string }>(june, "select create_group('Book Club', '', $1) as g", [week]);
  for (const g of [group, other]) await as(june, 'select set_group_goal($1, $2, $3)', [g, run, week]);
  await checkIn(june, run);
  const state = async () =>
    (await groups(june)).groups
      .map((g: { members: { goal: string | null }[]; marks: { goal: string | null }[] }) => [
        g.members[0].goal,
        g.marks.map((m) => m.goal),
      ]);
  assert.deepEqual(await state(), [[run, [run]], [run, [run]]]);
  await as(june, 'delete from goals where id = $1', [run]);
  assert.deepEqual(await state(), [[null, [null]], [null, [null]]]);
});

test('clearing notifications empties only your own list, up to what was on screen', async () => {
  const list = async (who: string) =>
    (await as<{ id: string; kind: string }>(who, 'select id::text, kind from notices order by notices.id'));
  await as(june, "select send_nudge($1, 'Hi', '')", [ian]);
  const [invited, nudged] = (await list(ian)).slice(-2);
  assert.deepEqual([invited.kind, nudged.kind], ['group_invite', 'nudge']);
  await as(ian, 'select clear_notices($1, true)', [nudged.id]);
  assert.deepEqual(await list(ian), [nudged]);
  await as(ian, 'select clear_notices($1, false)', [invited.id]);
  assert.deepEqual(await list(ian), [nudged]);
  await as(ian, 'select clear_notices($1, false)', [nudged.id]);
  assert.deepEqual(await list(ian), []);
  assert.equal((await list(eunice)).length > 0, true);
  // The invite itself is still waiting.
  assert.equal((await groups(ian)).invites.length, 1);
});
