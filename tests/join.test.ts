import { test } from 'node:test';
import assert from 'node:assert/strict';
import { practice, practiceBackend, type Box } from '../src/backend.ts';
import { inviteLink, inviteMessage, nextStep, readInvite } from '../src/joinRules.ts';

test('an invite is the way in, and members can answer another one', () => {
  assert.equal(nextStep({}), 'closed');
  assert.equal(nextStep({ inviter: null }), 'closed');
  assert.equal(nextStep({ inviter: 'Mira' }), 'join');
  assert.equal(nextStep({ username: 'June', inviter: 'Mira' }), 'invite');
  assert.equal(nextStep({ username: 'June', inviter: null }), 'home');
});

test('the invite message says who it is from and ends with the link', () => {
  const link = inviteLink('https://example.com/goals/join', 'secret');
  const message = inviteMessage('李伟', link);
  assert.ok(message.includes('李伟') && message.endsWith(' ' + link));
});

test('the invite secret stays out of the address sent to the server', () => {
  const url = new URL(inviteLink('https://example.com/goals/join', 'secret'));
  assert.equal(url.pathname + url.search, '/goals/join');
  assert.equal(readInvite(url.hash), 'secret');
  assert.equal(readInvite(''), undefined);
});

test('practice joining survives a reload and an invite works once', async () => {
  const saved = new Map<string, string>();
  const box: Box = {
    getItem: (key) => saved.get(key) ?? null,
    setItem: (key, value) => void saved.set(key, value),
    removeItem: (key) => void saved.delete(key),
  };
  const first = practiceBackend(box);
  assert.equal(await first.join('guess', 'June', '2026-12-28'), false);
  assert.equal(await first.me(), null);
  assert.equal(await first.join(practice.invite, 'June', '2026-12-28'), true);
  const reloaded = practiceBackend(box);
  assert.deepEqual(await reloaded.me(), { username: 'June' });
  assert.equal(await reloaded.join(practice.invite, 'Rowan', '2026-12-28'), false);
  assert.equal(await reloaded.accept(practice.invite, '2026-12-28'), false);
});
