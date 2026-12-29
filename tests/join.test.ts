import { test } from 'node:test';
import assert from 'node:assert/strict';
import { practice, practiceBackend, type Box } from '../src/backend.ts';
import { cleanCode, cleanEmail, inviteLink, nextStep, readInvite } from '../src/joinRules.ts';

test('people sign in, pick a name, then answer their invite', () => {
  const inviter = 'Mira';
  assert.equal(nextStep({ signedIn: false, codeSent: false, inviter }), 'email');
  assert.equal(nextStep({ signedIn: false, codeSent: true, inviter }), 'code');
  assert.equal(nextStep({ signedIn: true, codeSent: true, inviter }), 'name');
  assert.equal(nextStep({ signedIn: true, codeSent: true, username: 'June', inviter }), 'invite');
  assert.equal(nextStep({ signedIn: true, codeSent: true, username: 'June', inviter: null }), 'done');
});

test('emails and pasted codes are tidied', () => {
  assert.equal(cleanEmail('  June@Example.com '), 'june@example.com');
  for (const bad of ['', 'june', 'june@example', 'a b@example.com']) assert.equal(cleanEmail(bad), null);
  assert.equal(cleanCode(' 246 810\n'), '246810');
});

test('the invite secret stays out of the address sent to the server', () => {
  const url = new URL(inviteLink('https://example.com', 'secret'));
  assert.equal(url.pathname + url.search, '/join');
  assert.equal(readInvite(url.hash), 'secret');
  assert.equal(readInvite(''), undefined);
});

test('practice sign-in survives a reload and an invite works once', async () => {
  const saved = new Map<string, string>();
  const box: Box = {
    getItem: (key) => saved.get(key) ?? null,
    setItem: (key, value) => void saved.set(key, value),
    removeItem: (key) => void saved.delete(key),
  };
  const first = practiceBackend(box);
  assert.equal(await first.verify('june@example.com', '000000'), false);
  assert.equal(await first.me(), null);
  assert.equal(await first.verify('june@example.com', practice.code), true);
  await first.saveName('June');
  const reloaded = practiceBackend(box);
  assert.deepEqual(await reloaded.me(), { email: 'june@example.com', username: 'June' });
  assert.equal(await reloaded.accept(practice.invite), true);
  assert.equal(await reloaded.accept(practice.invite), false);
});
