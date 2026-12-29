import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getDraftData, newGoal } from '../src/data.ts';
import { groupConflict, privateGoal, saveEntry, streak, toggle, shortNames } from '../src/goalRules.ts';
import { visibleTo } from '../src/rules.ts';
const { goals } = getDraftData('My goal');
const entry = { week: 0, met: false, text: 'I tried', next: 'Try again' };
test('intro is private and only selected people see a shared goal', () => {
  const g = goals[0];
  assert.ok(privateGoal(g));
  assert.ok(!visibleTo(g, 'x', ['six']));
  const shared = { ...g, pals: toggle(g.pals, 'x') };
  assert.ok(visibleTo(shared, 'x', []));
  assert.ok(!visibleTo(shared, 'y', []));
  assert.ok(privateGoal({ ...g, pals: toggle(shared.pals, 'x') }));
});
test('a group has one competing goal', () => {
  assert.equal(groupConflict(goals, goals[0], 'six')?.id, 'run');
  assert.equal(groupConflict(goals, goals[1], 'six'), undefined);
});
test('editing a check-in preserves history and this week’s target', () => {
  const g = goals[1];
  const edited = saveEntry(saveEntry(g, entry), { ...entry, text: 'Updated' });
  assert.equal(edited.entries.length, 4);
  assert.equal(edited.entries[0].text, 'Updated');
  assert.equal(edited.target, g.target);
  assert.deepEqual(edited.entries.slice(1), g.entries);
});
test('streaks count distinct consecutive weeks by audience, independent of target', () => {
  const cards = [...goals, saveEntry(goals[0], entry)];
  assert.equal(streak(cards, true), 4);
  assert.equal(streak(cards, false), 3);
  assert.equal(streak([saveEntry(newGoal('a', 'a'), { ...entry, week: 2 })], true), 0);
});

test('a long list of names ends in a count', () => {
  assert.equal(shortNames([]), '');
  assert.equal(shortNames(['Ana', 'Bo', 'Cy', 'Di']), 'Ana, Bo, Cy, Di');
  assert.equal(shortNames(['Ana', 'Bo', 'Cy', 'Di', 'Ed']), 'Ana, Bo, Cy, +2 others');
});
