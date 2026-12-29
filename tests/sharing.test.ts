import { test, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

// Runs the real migrations in local Postgres. Only Supabase's sign-in is stubbed.
const owner = '00000000-0000-4000-8000-000000000001';
const pal = '00000000-0000-4000-8000-000000000002';
const stranger = '00000000-0000-4000-8000-000000000003';
const goal = '00000000-0000-4000-8000-0000000000aa';
const tables = ['profiles', 'pals', 'invites', 'goals', 'goal_shares', 'entries'];
let db: PGlite;

before(async () => {
  db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated; create role supabase_auth_admin;
    create schema auth; grant usage on schema auth to anon, authenticated;
    create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable
      as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    -- Match Supabase's permissive defaults, so a missing revoke fails here too.
    alter default privileges in schema public grant all on tables to anon, authenticated;
    alter default privileges in schema public grant all on functions to anon, authenticated;
  `);
  const folder = new URL('../supabase/migrations/', import.meta.url);
  for (const file of readdirSync(folder).sort()) await db.exec(readFileSync(new URL(file, folder), 'utf8'));
});
after(() => db.close());

async function as<T = Record<string, unknown>>(user: string | null, sql: string, args: unknown[] = []) {
  return db.transaction(async (tx) => {
    await tx.query("select set_config('request.jwt.claim.sub', $1, true)", [user ?? '']);
    await tx.exec('set local role ' + (user ? 'authenticated' : 'anon'));
    return (await tx.query<T>(sql, args)).rows;
  });
}
const count = async (user: string, table: string) => (await as(user, `select id from ${table}`)).length;
const share = () => as(owner, 'insert into goal_shares (goal_id, pal) values ($1, $2)', [goal, pal]);
const invite = async () => (await as<{ token: string }>(owner, 'select create_invite() as token'))[0].token;
const accept = (user: string, token: string) => as(user, 'select accept_invite($1)', [token]);
const denied = /permission denied|row-level security/;

beforeEach(async () => {
  await db.exec('delete from auth.users');
  for (const [id, name] of [[owner, 'June'], [pal, 'Mira'], [stranger, 'Rowan']]) {
    await db.query('insert into auth.users values ($1)', [id]);
    await db.query('insert into profiles (id, username) values ($1, $2)', [id, name]);
  }
  await as(owner, "insert into goals (id, title) values ($1, 'Learn to kayak')", [goal]);
  await as(owner, "insert into entries (goal_id, week_start, met) values ($1, '2026-12-21', true)", [goal]);
  await accept(pal, await invite());
});

test('a new goal is private, even from a pal', async () => {
  assert.equal(await count(owner, 'goals'), 1);
  assert.equal(await count(pal, 'goals'), 0);
  assert.equal(await count(pal, 'entries'), 0);
});

test('sharing shows the goal to that pal only', async () => {
  await share();
  assert.equal(await count(pal, 'goals'), 1);
  for (const table of ['goals', 'entries']) assert.equal(await count(stranger, table), 0);
  for (const table of ['goal_shares', 'pals'])
    assert.equal((await as(stranger, `select * from ${table}`)).length, 0);
  assert.deepEqual(await as(stranger, 'select username from profiles'), [{ username: 'Rowan' }]);
});

test('signed-out visitors are refused everywhere', async () => {
  for (const table of tables) await assert.rejects(as(null, `select 1 from ${table}`), denied);
  await assert.rejects(as(null, 'select create_invite()'), denied);
  await assert.rejects(as(null, "select accept_invite('x')"), denied);
});

test('a pal can read but not change a shared goal', async () => {
  await share();
  await as(pal, "update goals set title = 'Changed'");
  await as(pal, 'delete from goals');
  assert.deepEqual(await as(owner, 'select title from goals'), [{ title: 'Learn to kayak' }]);
  await assert.rejects(
    as(pal, "insert into entries (goal_id, week_start, met) values ($1, '2026-12-28', true)", [goal]),
    denied,
  );
});

test('people cannot share with a stranger or let themselves in', async () => {
  const sql = 'insert into goal_shares (goal_id, pal) values ($1, $2)';
  await assert.rejects(as(owner, sql, [goal, stranger]), denied);
  await assert.rejects(as(stranger, sql, [goal, stranger]), denied);
  await assert.rejects(as(pal, sql, [goal, pal]), denied);
  await assert.rejects(as(stranger, 'insert into pals values ($1, $2)', [owner, stranger]), denied);
});

test('owners cannot forge server dates or create goals for someone else', async () => {
  await assert.rejects(
    as(owner, "insert into goal_shares (goal_id, pal, shared_at) values ($1, $2, '2020-01-01')", [goal, pal]),
    denied,
  );
  await assert.rejects(as(stranger, "insert into goals (owner, title) values ($1, 'x')", [owner]), denied);
});

test('unsharing removes access straight away', async () => {
  await share();
  await as(owner, 'delete from goal_shares');
  assert.equal(await count(pal, 'goals'), 0);
  assert.equal(await count(pal, 'entries'), 0);
});

test('either person ending the friendship ends its shares', async () => {
  await share();
  await as(pal, 'delete from pals');
  assert.equal(await count(pal, 'goals'), 0);
  assert.equal((await as(owner, 'select * from goal_shares')).length, 0);
});

test('invites work for a group, but not after expiry, revocation or for yourself', async () => {
  const invalid = /no longer valid/;
  const shared = await invite();
  await assert.rejects(accept(owner, shared), invalid);
  await accept(stranger, shared);
  // Someone who is already a pal doesn't use up a place.
  await assert.rejects(accept(pal, shared), invalid);
  assert.equal(await rows('select max(uses)::int as n from invites'), 1);
  await as(stranger, 'delete from pals');
  await accept(stranger, shared);

  await as(stranger, 'delete from pals');
  const expired = await invite();
  await db.exec("update invites set expires_at = now() - interval '1 second'");
  await assert.rejects(accept(stranger, expired), invalid);

  const revoked = await invite();
  await as(owner, 'delete from invites');
  await assert.rejects(accept(stranger, revoked), invalid);
  await assert.rejects(as(owner, 'select token_hash from invites'), denied);
});

test('deleting an account removes its goals, check-ins and shares', async () => {
  await share();
  await db.query('delete from auth.users where id = $1', [owner]);
  for (const table of ['goals', 'entries', 'goal_shares', 'pals', 'invites'])
    assert.equal((await db.query(`select 1 from ${table}`)).rows.length, 0);
});

// Check in for the week that is `offset` weeks from now.
async function checkIn(offset: number) {
  const { rows } = await db.query<{ week: string }>(
    "select (date_trunc('week', now()) + $1 * interval '7 days')::date::text as week",
    [offset],
  );
  await as(owner, 'insert into entries (goal_id, week_start, met) values ($1, $2, true)', [
    goal,
    rows[0].week,
  ]);
  return rows[0].week;
}
const weeksSeen = async (user: string) =>
  (await as<{ week: string }>(user, 'select week_start::text as week from entries order by 1')).map((r) => r.week);

test('pals see check-ins from the week of sharing onward', async () => {
  await as(owner, 'delete from entries');
  const last = await checkIn(-1);
  const current = await checkIn(0);
  await share();
  const next = await checkIn(1);
  assert.deepEqual(await weeksSeen(pal), [current, next]);
  assert.deepEqual(await weeksSeen(owner), [last, current, next]);
  assert.deepEqual(await weeksSeen(stranger), []);
});

test('filling in an older week after sharing keeps it private', async () => {
  await as(owner, 'delete from entries');
  await share();
  await checkIn(-1);
  assert.deepEqual(await weeksSeen(pal), []);
});

test('new accounts need a live invite', async () => {
  const signUp = async (metadata: object) => {
    const event = { user: { email: 'new@example.com', user_metadata: metadata } };
    return db.transaction(async (tx) => {
      await tx.exec('set local role supabase_auth_admin');
      const { rows } = await tx.query<{ r: { error?: object } }>('select require_invite($1::jsonb) as r', [
        JSON.stringify(event),
      ]);
      return !rows[0].r.error;
    });
  };
  const token = await invite();
  assert.equal(await signUp({ invite: token }), true);
  assert.equal(await signUp({}), false);
  assert.equal(await signUp({ invite: 'guess' }), false);
  await accept(stranger, token);
  assert.equal(await signUp({ invite: token }), true);
  await as(owner, 'delete from invites');
  assert.equal(await signUp({ invite: token }), false);
  for (const user of [null, stranger])
    await assert.rejects(as(user, "select require_invite('{}'::jsonb)"), denied);
});

test('an invite link reveals only the sender’s name, and only while it works', async () => {
  const peek = async (user: string | null, token: string) =>
    (await as<{ name: string | null }>(user, 'select peek_invite($1) as name', [token]))[0].name;
  const token = await invite();
  assert.equal(await peek(null, token), 'June');
  assert.equal(await peek(owner, token), null);
  assert.equal(await peek(null, 'guess'), null);
  assert.equal(await peek(pal, token), null);
  await accept(stranger, token);
  assert.equal(await peek(stranger, token), null);
  assert.equal(await peek(null, token), 'June');
  await db.exec('update invites set uses = 50');
  assert.equal(await peek(null, token), null);
});

test('sharing starts from the week on the sharer’s own calendar', async () => {
  await as(owner, 'delete from entries');
  const last = await checkIn(-1);
  const current = await checkIn(0);
  const shareFrom = (user: string, week: string) =>
    as(user, 'insert into goal_shares (goal_id, pal, from_week) values ($1, $2, $3)', [goal, pal, week]);
  // Still last week where the sharer lives, although UTC has moved on.
  await shareFrom(owner, last);
  assert.deepEqual(await weeksSeen(pal), [last, current]);
  await as(owner, 'delete from goal_shares');
  await assert.rejects(shareFrom(owner, '2026-12-30'), /check constraint/);
  await assert.rejects(shareFrom(pal, last), denied);
});

test('a pal cannot move the week sharing started', async () => {
  await share();
  await assert.rejects(as(pal, "update goal_shares set from_week = '2020-01-06'"), denied);
});

const joinAs = (user: string, token: string, name = 'New') =>
  as(user, 'select join_with_invite($1, $2)', [token, name]);
const newcomer = async (n: number) => {
  const id = '00000000-0000-4000-8000-00000000010' + n;
  await db.query('insert into auth.users values ($1)', [id]);
  return id;
};
const names = async (user: string) =>
  (await as<{ username: string }>(user, 'select username from profiles order by 1')).map((r) => r.username);

test('joining with an invite saves the name and makes the pair pals', async () => {
  const user = await newcomer(1);
  await joinAs(user, await invite(), '李伟');
  assert.deepEqual(await names(user), ['June', '李伟']);
  assert.equal(await count(user, 'goals'), 0);
});

test('one link lets in a whole group, up to its limit', async () => {
  const token = await invite();
  const [ian, eunice, late] = [await newcomer(1), await newcomer(2), await newcomer(3)];
  await joinAs(ian, token, 'Ian');
  await joinAs(eunice, token, 'Eunice');
  // Each is the sender's pal. They don't become each other's.
  assert.deepEqual(await names(ian), ['Ian', 'June']);
  assert.deepEqual(await names(eunice), ['Eunice', 'June']);
  assert.deepEqual(await names(owner), ['Eunice', 'Ian', 'June', 'Mira']);
  await db.exec('update invites set uses = 50');
  await assert.rejects(joinAs(late, token), /no longer valid/);
  assert.deepEqual(await names(late), []);
});

test('turning off links leaves other people’s alone', async () => {
  const mine = await invite();
  const theirs = (await as<{ token: string }>(pal, 'select create_invite() as token'))[0].token;
  await as(owner, 'delete from invites where inviter is not null');
  await assert.rejects(joinAs(await newcomer(1), mine), /no longer valid/);
  await joinAs(await newcomer(2), theirs);
  await assert.rejects(as(owner, 'update invites set uses = 0'), denied);
});

test('a refused name leaves the invite usable', async () => {
  const user = await newcomer(1);
  const token = await invite();
  await assert.rejects(joinAs(user, token, '  '), /check constraint/);
  await joinAs(user, token);
  assert.equal((await names(user)).length, 2);
});

test('nobody gets in around the invite', async () => {
  const user = await newcomer(1);
  await assert.rejects(as(user, "insert into profiles (id, username) values ($1, 'Me')", [user]), denied);
  await assert.rejects(joinAs(user, 'guess'), /no longer valid/);
  await assert.rejects(as(null, "select join_with_invite('x', 'Me')"), denied);
  await assert.rejects(as(user, 'select create_invite()'), /foreign key/);
  await assert.rejects(as(user, "insert into goals (title) values ('Mine')"), /foreign key|row-level security/);
  const token = await invite();
  await db.query("update invites set expires_at = now() - interval '1 minute'");
  await assert.rejects(joinAs(user, token), /no longer valid/);
});

test('an owner-made starter invite lets someone in without a pal', async () => {
  const user = await newcomer(1);
  await db.query("insert into invites (inviter, token_hash) values (null, sha256(convert_to('start', 'UTF8')))");
  const peek = await as<{ name: string }>(null, "select peek_invite('start') as name");
  assert.equal(peek[0].name, 'Goal app');
  await joinAs(user, 'start');
  assert.deepEqual(await names(user), ['New']);
  await assert.rejects(joinAs(await newcomer(2), 'start'), /no longer valid/);
});

const activeWeeks = async (user: string) =>
  (await as<{ w: string }>(user, 'select week_start::text as w from active_weeks order by 1')).map((r) => r.w);
const rows = async (sql: string) => (await db.query<{ n: number }>(sql)).rows[0].n;

test('deleting a goal removes its check-ins for everyone but keeps the weeks', async () => {
  await as(owner, 'delete from entries');
  await db.exec('delete from active_weeks');
  const week = await checkIn(0);
  await share();
  for (const user of [pal, stranger]) await as(user, 'delete from goals');
  assert.equal(await count(owner, 'goals'), 1);
  await as(owner, 'delete from goals where id = $1', [goal]);
  for (const user of [owner, pal]) {
    assert.equal(await count(user, 'goals'), 0);
    assert.equal(await count(user, 'entries'), 0);
  }
  assert.equal(await rows('select count(*)::int as n from entries'), 0);
  assert.deepEqual(await activeWeeks(owner), [week]);
});

test('active weeks are private and only come from checking in', async () => {
  await share();
  assert.deepEqual(await activeWeeks(owner), ['2026-12-21']);
  assert.deepEqual(await activeWeeks(pal), []);
  await assert.rejects(as(null, 'select * from active_weeks'), denied);
  await assert.rejects(as(owner, "insert into active_weeks values ($1, '2026-12-14')", [owner]), denied);
  await assert.rejects(as(owner, 'delete from active_weeks'), denied);
});

test('deleting an account removes everything of theirs and nothing of anyone else’s', async () => {
  await share();
  await invite();
  await as(pal, "insert into goals (title) values ('Garden')");
  await assert.rejects(as(null, 'select delete_account()'), denied);
  await as(owner, 'select delete_account()');
  for (const [table, column] of [['profiles', 'id'], ['goals', 'owner'], ['invites', 'inviter'], ['active_weeks', 'person']])
    assert.equal(await rows(`select count(*)::int as n from ${table} where ${column} = '${owner}'`), 0, table);
  for (const table of ['pals', 'goal_shares', 'entries'])
    assert.equal(await rows(`select count(*)::int as n from ${table}`), 0, table);
  assert.equal(await rows('select count(*)::int as n from auth.users'), 2);
  assert.deepEqual(await names(pal), ['Mira']);
  assert.equal(await count(pal, 'goals'), 1);
  // The old sign-in can linger for up to an hour. It must be useless.
  await as(owner, 'select delete_account()');
  await assert.rejects(as(owner, "insert into goals (title) values ('Back')"), /foreign key|row-level security/);
});
