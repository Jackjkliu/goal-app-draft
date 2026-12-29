import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readCode } from '../src/joinRules.ts';
import { recover, type Admin } from '../supabase/functions/recover/recover.ts';
import { openWorld } from './world.ts';

const june = '00000000-0000-4000-8000-000000000001';
const ian = '00000000-0000-4000-8000-000000000002';
test('a code can be typed the way people type on a phone', () => {
  const code = '7K2M9QXF4T8BW301';
  for (const typed of [
    '7K2M-9QXF-4T8B-W301',
    '7k2m-9qxf-4t8b-w301',
    ' 7K2M 9QXF 4T8B W301\n',
    '7K2M9QXF4T8BW301',
    // Lookalikes, and the longer dashes phones like to swap in.
    '7k2m-9qxf-4t8b-w3ol',
    '7K2M–9QXF—4T8B-W3Oi',
  ])
    assert.equal(readCode(typed), code);
});

async function start() {
  const world = await openWorld();
  for (const [id, name] of [[june, 'June'], [ian, 'Ian']])
    await world.db.exec(`insert into auth.users values ('${id}'); insert into profiles (id, username) values ('${id}', '${name}')`);
  const make = async (who: string) =>
    (await world.as<{ code: string }>(who, 'select create_recovery_code() as code'))[0].code;
  const emails = new Map<string, string>();
  // The database half is real. Supabase's own sign-in half is a stand-in.
  const admin: Admin = {
    rpc: async (_, { code }) => {
      const found = await world.db.transaction(async (tx) => {
        await tx.exec('set local role service_role');
        return tx.query<{ id: string | null }>('select whose_recovery_code($1) as id', [code]);
      });
      return { data: found.rows[0].id, error: null };
    },
    auth: {
      admin: {
        getUserById: async (id) => ({ data: { user: { email: emails.get(id) } }, error: null }),
        updateUserById: async (id, { email }) => (emails.set(id, email), { data: null, error: null }),
        generateLink: async ({ email }) => ({ data: { properties: { hashed_token: 'for ' + email } }, error: null }),
      },
    },
  };
  const send = (body: unknown) =>
    recover(new Request('https://x/recover', { method: 'POST', body: JSON.stringify(body) }), admin);
  return { ...world, make, send, admin };
}

test('a code opens its own account, more than once, until a new one replaces it', async () => {
  const { make, send } = await start();
  const [first, other] = [await make(june), await make(ian)];
  assert.match(first, /^([0-9A-HJKMNP-TV-Z]{4}-){3}[0-9A-HJKMNP-TV-Z]{4}$/);
  assert.notEqual(first, other);
  for (let i = 0; i < 2; i++)
    assert.deepEqual(await (await send({ code: readCode(first) })).json(), { token: `for ${june}@recovery.invalid` });
  const second = await make(june);
  assert.equal((await send({ code: readCode(first) })).status, 404);
  assert.equal((await send({ code: readCode(second) })).status, 200);
  assert.deepEqual(await (await send({ code: readCode(other) })).json(), { token: `for ${ian}@recovery.invalid` });
});

test('wrong and malformed codes are refused, and outages are not called wrong codes', async () => {
  const { send, admin } = await start();
  for (const body of [{ code: '0000000000000000' }, { code: '' }, { code: 5 }, {}, null, { code: "' or true --aaa" }])
    assert.ok([404].includes((await send(body)).status), JSON.stringify(body));
  admin.rpc = async () => ({ data: null, error: new Error('down') });
  assert.equal((await send({ code: '0000000000000000' })).status, 500);
});

test('nobody can read a code, look one up, or see that someone else has one', async () => {
  const { as, make } = await start();
  const code = readCode(await make(june));
  assert.equal((await as(june, 'select created_at from recovery_codes')).length, 1);
  assert.equal((await as(ian, 'select created_at from recovery_codes')).length, 0);
  for (const who of [june, ian, null]) {
    await assert.rejects(as(who, 'select code_hash from recovery_codes'), /permission denied/);
    await assert.rejects(as(who, 'select whose_recovery_code($1)', [code]), /permission denied/);
    await assert.rejects(as(who, 'delete from recovery_codes'), /permission denied/);
  }
  await assert.rejects(as(null, 'select create_recovery_code()'), /permission denied/);
});

test('deleting an account ends its code', async () => {
  const { as, make, send } = await start();
  const code = readCode(await make(june));
  await as(june, 'select delete_account()');
  assert.equal((await send({ code })).status, 404);
});
