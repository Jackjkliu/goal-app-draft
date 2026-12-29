import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cardColor, contrast, faceColor, firstColor, goals, inkOn } from '../src/colors.ts';
import { finishText } from '../src/weeks.ts';
import { openWorld } from './world.ts';

test('any color works on a card, and anything else becomes moss', () => {
  assert.equal(cardColor('sky'), goals.sky);
  assert.equal(cardColor('#12AbeF'), '#12AbeF');
  for (const odd of ['', 'toString', '#fff', 'red', '#12345g', 'url(x)']) assert.equal(cardColor(odd), goals.moss);
});

test('a goal’s title stays readable on every color', () => {
  const steps = ['00', '33', '66', '99', 'cc', 'ff'];
  for (const r of steps)
    for (const g of steps)
      for (const b of steps) {
        const card = '#' + r + g + b;
        assert.ok(contrast(inkOn(card), card) >= 4, card);
      }
});

test('the finish date says how long is left', () => {
  const say = (day: string) => finishText(day, '2026-12-29');
  assert.equal(say('2026-12-29'), 'Finish by today');
  assert.equal(say('2026-12-30'), 'Finish by Dec 30 · 1 day left');
  assert.equal(say('2027-01-11'), 'Finish by Jan 11, 2027 · 13 days left');
  assert.equal(say('2027-03-01'), 'Finish by Mar 1, 2027 · 9 weeks left');
  assert.equal(say('2026-12-01'), 'Finish date was Dec 1');
});

test('only the owner can set a finish date', async () => {
  const { db, as } = await openWorld();
  const [june, ian] = [1, 2].map((n) => '00000000-0000-4000-8000-00000000000' + n);
  for (const who of [june, ian])
    await db.exec(`insert into auth.users values ('${who}'); insert into profiles (id, username) values ('${who}', 'A')`);
  await db.exec(`insert into pals (a, b) values ('${june}', '${ian}')`);
  const [goal] = await as<{ id: string }>(june, "insert into goals (title, color, finish_by) values ('Run', '#123456', '2027-03-01') returning id");
  await as(june, `insert into goal_shares (goal_id, pal) values ('${goal.id}', '${ian}')`);
  await as(ian, 'update goals set finish_by = null');
  const [seen] = await as<{ day: string }>(ian, 'select finish_by::text as day from goals');
  assert.equal(seen.day, '2027-03-01');
});

test('a new card never starts in its owner’s letter color', () => {
  for (const name of ['Jack', 'J', 'Eunice', 'Ian', '🌱', '李'])
    for (let made = 0; made < 12; made++) assert.notEqual(firstColor(name, made), faceColor(name));
  // Six cards still use every other color.
  assert.equal(new Set([0, 1, 2, 3, 4].map((n) => firstColor('Jack', n))).size, 5);
});
