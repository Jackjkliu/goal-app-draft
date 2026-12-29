import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isOffensive } from '../src/nameFilter.ts';
import { nameProblem } from '../src/joinRules.ts';

const blocked = (names: string[]) => names.filter(isOffensive);

test('names in any script are allowed', () => {
  assert.deepEqual(
    blocked(['李伟', '王芳', 'さくら', '田中 太郎', '김민준', 'Нгуен', 'محمد', 'José', 'Zoë', 'A', '12345', '🌱']),
    [],
  );
});

test('real names that contain or resemble a flagged word are allowed', () => {
  assert.deepEqual(
    blocked([
      'Dikshit', 'Dick', 'Fuk Li', 'Shitole', 'Shital', 'Cummings', 'Cuma', 'Analise', 'Raper', 'Fagan',
      'Dyke', 'Bich Ngoc', 'Phuc Nguyen', 'Cockburn', 'Hancock', 'Cassandra', 'Wang', "O'Brien",
    ]),
    [],
  );
});

test('common swear words are caught, including simple disguises', () => {
  const words = ['fuck you', 'FUCKER', 'fuuuck', 'sh1t', 'b1tch', 'big bitches'];
  assert.deepEqual(blocked(words), words);
});

test('a name needs a letter in any language and must not be offensive', () => {
  for (const ok of ['A', '李伟', 'さくら', 'محمد', 'June 🌱', 'Shital']) assert.equal(nameProblem(ok), null);
  for (const bad of ['12345', '🌱', '...']) assert.match(nameProblem(bad)!, /letter/);
  assert.match(nameProblem('sh1t')!, /different/);
});
