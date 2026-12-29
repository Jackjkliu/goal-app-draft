import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isOffensive } from '../src/nameFilter.ts';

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
