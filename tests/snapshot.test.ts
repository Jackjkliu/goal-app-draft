import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mapPhotos, type Snapshot } from '../src/snapshot.ts';
import { newGoal } from '../src/data.ts';

test('restoring photos preserves framing, goals, privacy and past check-ins', () => {
  const crop = { x: -0.4, y: -0.1, zoom: 2, width: 2, height: 2 };
  const goal = newGoal('Learn to kayak', '6');
  goal.image = { uri: 'goal' };
  goal.entries.push({
    week: 2,
    text: 'Paddled a mile',
    next: 'Two miles',
    met: true,
    image: { uri: 'proof' },
  });
  const saved: Snapshot = {
    username: 'June',
    avatar: { uri: 'avatar', crop },
    cover: { uri: 'cover', crop },
    goals: [goal],
  };
  const restored = mapPhotos(saved, (name) => 'local/' + name);
  assert.deepEqual(restored.avatar, { uri: 'local/avatar', crop });
  assert.deepEqual(restored.cover, { uri: 'local/cover', crop });
  assert.deepEqual(restored.goals[0].image, { uri: 'local/goal' });
  assert.deepEqual(restored.goals[0].entries[0].image, { uri: 'local/proof' });
  assert.deepEqual(
    mapPhotos(restored, (uri) => uri.slice(6)),
    saved,
  );
});
