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
  user: { id, email: 'june@example.com', aud: 'authenticated' },
};

test('only keys that obey the database rules are accepted', () => {
  assert.ok(isPublicKey('sb_publishable_abc'));
  assert.ok(isPublicKey(['x', part({ role: 'anon' }), 'x'].join('.')));
  for (const bad of ['sb_secret_abc', ['x', part({ role: 'service_role' }), 'x'].join('.'), '', 'abc'])
    assert.ok(!isPublicKey(bad));
  assert.throws(() => supabaseBackend('https://project.example', 'sb_secret_abc'), /never a secret/);
});

test('an account is only requested with an invite', async () => {
  const { backend, sent } = setup({ '/auth/v1/otp': {} });
  assert.equal(await backend.sendCode('june@example.com', 'secret'), 'sent');
  assert.equal(await backend.sendCode('june@example.com'), 'sent');
  assert.equal(sent[0].body.create_user, true);
  assert.deepEqual(sent[0].body.data, { invite: 'secret' });
  assert.equal(sent[1].body.create_user, false);
});

test('refusals and rate limits are told apart from failures', async () => {
  const reply = (status: number, code: string) =>
    setup({ '/auth/v1/otp': { status, body: { code, message: code } } }).backend.sendCode('a@example.com', 'x');
  assert.equal(await reply(403, 'hook'), 'uninvited');
  assert.equal(await reply(422, 'otp_disabled'), 'uninvited');
  assert.equal(await reply(429, 'over_email_send_rate_limit'), 'wait');
  await assert.rejects(reply(500, 'unexpected_failure'));
});

test('a code signs in, then a name is saved', async () => {
  const { backend, sent } = setup({
    '/auth/v1/verify': { body: session },
    'GET /rest/v1/profiles': { body: [] },
    'POST /rest/v1/profiles': { status: 201 },
  });
  assert.equal(await backend.me(), null);
  assert.equal(await backend.verify('june@example.com', '246810'), true);
  assert.deepEqual(await backend.me(), { email: 'june@example.com', username: undefined });
  await backend.saveName('June');
  assert.deepEqual(sent.at(-1)!.body, { id, username: 'June' });
});

test('a wrong code is an answer, not a crash', async () => {
  const { backend } = setup({
    '/auth/v1/verify': { status: 403, body: { code: 'otp_expired', message: 'expired' } },
  });
  assert.equal(await backend.verify('june@example.com', '111111'), false);
});

test('invites report who sent them and whether they still work', async () => {
  const { backend } = setup({
    '/rest/v1/rpc/peek_invite': { body: 'Mira' },
    '/rest/v1/rpc/create_invite': { body: 'token' },
    '/rest/v1/rpc/accept_invite': { status: 400, body: { code: 'P0001', message: 'no longer valid' } },
  });
  assert.equal(await backend.inviter('x'), 'Mira');
  assert.equal(await backend.createInvite(), 'token');
  assert.equal(await backend.accept('x'), false);
});

test('home separates your goals from the ones pals share', async () => {
  const mira = '00000000-0000-4000-8000-000000000002';
  const row = { target: 'First step', entries: [], goal_shares: [{ pal: mira }] };
  const { backend } = setup({
    '/auth/v1/verify': { body: session },
    'GET /rest/v1/profiles': { body: [{ id, username: 'June' }, { id: mira, username: 'Mira' }] },
    'GET /rest/v1/goals': {
      body: [
        {
          ...row,
          id: 'a',
          title: 'Kayak',
          owner: id,
          entries: [
            { week_start: '2026-12-21', text: 'one', met: true, next: 'x' },
            { week_start: '2026-12-28', text: 'two', met: false, next: 'y' },
          ],
        },
        { ...row, id: 'b', title: 'Garden', owner: mira, goal_shares: [{ pal: id }] },
      ],
    },
  });
  await assert.rejects(backend.home());
  await backend.verify('june@example.com', '246810');
  const { goals, pals } = await backend.home();
  assert.deepEqual(pals, [{ id: mira, name: 'Mira' }]);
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
