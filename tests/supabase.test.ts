import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isPublicKey, supabaseBackend } from '../src/supabaseBackend.ts';

const id = '00000000-0000-4000-8000-000000000001';
type Reply = { status?: number; body?: unknown };

// The real client library, with scripted replies in place of the network.
function setup(replies: Record<string, Reply>) {
  const sent: { path: string; method: string; body: any }[] = [];
  const saved = new Map<string, string>();
  const backend = supabaseBackend('https://project.example', 'sb_publishable_test', {
    auth: {
      persistSession: true,
      autoRefreshToken: false,
      storage: {
        getItem: (k) => saved.get(k) ?? null,
        setItem: (k, v) => void saved.set(k, v),
        removeItem: (k) => void saved.delete(k),
      },
    },
    global: {
      fetch: async (input, init) => {
        const path = new URL(String(input)).pathname;
        const method = init?.method ?? 'GET';
        sent.push({ path, method, body: init?.body ? JSON.parse(String(init.body)) : undefined });
        const { status = 200, body = {} } = replies[method + ' ' + path] ?? replies[path] ?? { status: 500 };
        return new Response(status === 204 ? null : JSON.stringify(body), {
          status,
          headers: { 'content-type': 'application/json', 'x-supabase-api-version': '2024-01-01' },
        });
      },
    },
  });
  return { backend, sent };
}
const part = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
const session = {
  access_token: [part({ alg: 'HS256' }), part({ sub: id, exp: 4102444800 }), 'x'].join('.'),
  refresh_token: 'r',
  token_type: 'bearer',
  expires_in: 3600,
  user: { id, aud: 'authenticated', is_anonymous: true },
};

test('only keys that obey the database rules are accepted', () => {
  assert.ok(isPublicKey('sb_publishable_abc'));
  assert.ok(isPublicKey(['x', part({ role: 'anon' }), 'x'].join('.')));
  for (const bad of ['sb_secret_abc', ['x', part({ role: 'service_role' }), 'x'].join('.'), '', 'abc'])
    assert.ok(!isPublicKey(bad));
  assert.throws(() => supabaseBackend('https://project.example', 'sb_secret_abc'), /never a secret/);
});

const signup = 'POST /auth/v1/signup';
const joining = '/rest/v1/rpc/join_with_invite';

test('joining makes an account with the invite, without an email', async () => {
  const { backend, sent } = setup({
    [signup]: { body: session },
    [joining]: { status: 204 },
    'GET /rest/v1/profiles': { body: [{ username: 'June' }] },
  });
  assert.equal(await backend.me(), null);
  assert.equal(await backend.join('secret', 'June', '2026-12-28'), true);
  assert.deepEqual(sent[0].body.data, { invite: 'secret' });
  assert.equal(sent[0].body.email, undefined);
  assert.deepEqual(sent[1].body, { token: 'secret', name: 'June', week: '2026-12-28' });
  assert.deepEqual(await backend.me(), { username: 'June' });
});

test('a used invite is an answer, and other failures are errors', async () => {
  const reply = (status: number, code: string) =>
    setup({ [signup]: { status, body: { code, message: code } } }).backend.join('x', 'June', '2026-12-28');
  assert.equal(await reply(403, 'hook'), false);
  await assert.rejects(reply(422, 'anonymous_provider_disabled'));
  await assert.rejects(reply(429, 'over_request_rate_limit'));
  await assert.rejects(reply(500, 'unexpected_failure'));
  const raced = setup({
    [signup]: { body: session },
    [joining]: { status: 400, body: { code: 'P0001', message: 'no longer valid' } },
  });
  assert.equal(await raced.backend.join('x', 'June', '2026-12-28'), false);
});

test('trying again after a dropped connection reuses the same account', async () => {
  const replies: Record<string, Reply> = { [signup]: { body: session }, [joining]: { status: 500 } };
  const { backend, sent } = setup(replies);
  await assert.rejects(backend.join('x', 'June', '2026-12-28'));
  replies[joining] = { status: 204 };
  assert.equal(await backend.join('x', 'June', '2026-12-28'), true);
  assert.equal(sent.filter((r) => r.path === '/auth/v1/signup').length, 1);
});

test('invites report who sent them and whether they still work', async () => {
  const { backend } = setup({
    '/rest/v1/rpc/peek_link': { body: { from: 'Mira', group: null } },
    '/rest/v1/rpc/create_invite': { body: 'token' },
    '/rest/v1/rpc/accept_invite': { status: 400, body: { code: 'P0001', message: 'no longer valid' } },
  });
  assert.equal((await backend.peek('x'))?.from, 'Mira');
  assert.equal(await backend.createInvite(), 'token');
  assert.equal(await backend.accept('x', '2026-12-28'), false);
});

test('turning off links sends a filtered delete', async () => {
  const { backend, sent } = setup({ 'DELETE /rest/v1/invites': { status: 204 } });
  await backend.endInvites();
  assert.equal(sent.length, 1);
  await assert.rejects(setup({}).backend.endInvites());
});

test('home separates your goals from the ones pals share', async () => {
  const mira = '00000000-0000-4000-8000-000000000002';
  const row = { target: 'First step', entries: [], goal_ideas: [], daily: false, goal_days: [], goal_shares: [{ pal: mira }] };
  const { backend, sent } = setup({
    [signup]: { body: session },
    [joining]: { status: 204 },
    'GET /rest/v1/profiles': { body: [{ id, username: 'June' }, { id: mira, username: 'Mira' }, { id: 'c', username: 'Group only' }] },
    'GET /rest/v1/pals': { body: [{ a: id, b: mira }] },
    '/rest/v1/rpc/my_groups': { body: { groups: [], invites: [] } },
    '/rest/v1/rpc/my_group_goals': { body: [] },
    '/rest/v1/rpc/my_notices': { body: [] },
    'GET /rest/v1/photo_edits': { body: [] },
    'GET /rest/v1/recovery_codes': { body: [] },
    'GET /rest/v1/goal_mutes': { body: [{ goal_id: 'b' }] },
    'GET /rest/v1/goal_marks': { body: [{ goal_id: 'a', group_goal_id: null, tag: 'Health', pinned: true }] },
    '/rest/v1/rpc/my_people': { body: { requests: [], asked: [], blocked: [] } },
    'POST /storage/v1/object/sign/photos': {
      body: [{ path: id + '/a.jpg', signedURL: '/object/sign/photos/a?token=t', error: null }],
    },
    'GET /rest/v1/active_weeks': { body: [{ week_start: '2026-12-28', reached: 2 }] },
    'GET /rest/v1/goals': {
      body: [
        {
          ...row,
          id: 'a',
          title: 'Kayak',
          owner: id,
          entries: [
            { week_start: '2026-12-21', text: 'one', met: true, next: 'x', entry_reactions: [], photo: id + '/a.jpg' },
            { week_start: '2026-12-28', text: 'two', met: false, next: 'y', entry_reactions: [] },
          ],
        },
        { ...row, id: 'b', title: 'Garden', owner: mira, goal_ideas: [], daily: false, goal_days: [], goal_shares: [{ pal: id }] },
      ],
    },
  });
  await assert.rejects(backend.home());
  await backend.join('x', 'June', '2026-12-28');
  const { goals, pals, people, reached } = await backend.home();
  // One on a goal that exists, and two kept from deleted ones.
  assert.equal(reached, 3);
  // Someone from a group isn't a pal.
  assert.deepEqual(Object.values(people).map((p) => p.name), ['June', 'Mira', 'Group only']);
  assert.match(goals[0].checkIns[1].photo!.uri, /^https:.*token=t$/);
  // The same link is reused, so pictures don't reload on every refresh.
  await backend.home();
  assert.equal(sent.filter((r) => r.path.includes('/sign/')).length, 1);
  assert.deepEqual(pals, [{ id: mira, name: 'Mira' }]);
  assert.deepEqual(goals.map((g) => g.muted), [false, true]);
  assert.deepEqual(goals.map((g) => [g.tag, g.pinned]), [['Health', true], [undefined, undefined]]);
  assert.deepEqual(goals.map((g) => [g.title, g.mine, g.owner, g.sharedWith]), [
    ['Kayak', true, 'June', [mira]],
    ['Garden', false, 'Mira', []],
  ]);
  assert.deepEqual(goals[0].checkIns.map((c) => c.week), ['2026-12-28', '2026-12-21']);
});

test('checking in twice in a week edits the first one', async () => {
  const { backend, sent } = setup({
    'POST /rest/v1/entries': { status: 409, body: { code: '23505', message: 'duplicate' } },
    'PATCH /rest/v1/entries': { status: 204 },
  });
  await backend.checkIn('a', { week: '2026-12-28', text: 'Again', met: true, next: 'More' });
  assert.deepEqual(sent.map((r) => r.method), ['POST', 'PATCH']);
  assert.deepEqual(sent[1].body, { text: 'Again', met: true, next: 'More' });
});

test('a browser left with a deleted account can join again', async () => {
  let old = true;
  const replies: Record<string, Reply> = {
    [signup]: { body: session },
    '/auth/v1/logout': { status: 204 },
    get [joining]() {
      const reply = old ? { status: 409, body: { code: '23503', message: 'no such user' } } : { status: 204 };
      old = false;
      return reply;
    },
  };
  const { backend, sent } = setup(replies);
  assert.equal(await backend.join('fresh', 'June', '2026-12-28'), true);
  assert.equal(sent.filter((r) => r.path === '/auth/v1/signup').length, 2);
});

test('deleting an account also forgets it in this browser', async () => {
  const { backend } = setup({
    [signup]: { body: session },
    [joining]: { status: 204 },
    '/storage/v1/object/list/photos': { body: [] },
    '/rest/v1/rpc/delete_account': { status: 204 },
    '/auth/v1/logout': { status: 403, body: { code: 'user_not_found', message: 'gone' } },
  });
  await backend.join('x', 'June', '2026-12-28');
  await backend.deleteAccount();
  assert.equal(await backend.me(), null);
});

test('a failed deletion is reported and changes nothing here', async () => {
  const { backend } = setup({
    [signup]: { body: session },
    [joining]: { status: 204 },
    'GET /rest/v1/profiles': { body: [{ username: 'June' }] },
  });
  await backend.join('x', 'June', '2026-12-28');
  await assert.rejects(backend.deleteAccount());
  await assert.rejects(backend.deleteGoal('a'));
  assert.deepEqual(await backend.me(), { username: 'June' });
});

test('the daily nudge limit is an answer, not an error', async () => {
  const note = { message: 'Go!', quote: '', photo: null };
  const full = setup({ '/rest/v1/rpc/send_nudge': { status: 400, body: { code: 'P0002', message: 'limit' } } });
  assert.equal(await full.backend.nudge('a', note), false);
  assert.equal(await setup({ '/rest/v1/rpc/send_nudge': { body: 'x' } }).backend.nudge('a', note), true);
  await assert.rejects(setup({}).backend.nudge('a', note));
});

test('nudge history asks for one pal’s nudges and keeps their order', async () => {
  const row = { id: 'n', sender: 'a', thread: null, message: 'Go!', quote: '', photo: null, at: '2026-12-29T01:00:00.123456+00:00' };
  const { backend } = setup({ '/rest/v1/rpc/nudge_history': { body: [row, { ...row, id: 'm', sender: id }] } });
  const found = await backend.nudges('a', 50);
  assert.deepEqual(found.map((n) => [n.id, n.sender, n.at]), [['n', 'a', row.at], ['m', id, row.at]]);
  await assert.rejects(setup({}).backend.nudges('a', 50));
});

test('the photo fade is saved with a goal, and left alone when it isn’t mentioned', async () => {
  const { backend, sent } = setup({ 'PATCH /rest/v1/goals': { status: 204 } });
  const goal = { title: 'Kayak', target: '', color: 'sky', photo: null };
  await backend.editGoal('a', { ...goal, fade: false });
  await backend.editGoal('a', goal);
  assert.deepEqual(sent.map((r) => r.body), [{ ...goal, photo_fade: false }, goal]);
});
