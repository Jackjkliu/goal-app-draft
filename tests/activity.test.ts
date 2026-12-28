import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getDraftData } from '../src/data.ts';
import { activity, sharedUpdates, canAdd, requestFriend } from '../src/activityRules.ts';
import { privateGoal } from '../src/goalRules.ts';

const data = getDraftData('Private intro');
const neighbor = data.groups[1].members.find(
  (owner) => owner !== 'me' && !data.friends.includes(owner),
)!;
test('latest feed has one item per shared goal, newest first with pals ranked first inside a week', () => {
  const rows = activity(data, data.goals);
  assert.equal(new Set(rows.map((r) => r.id)).size, rows.length);
  assert.ok(rows.every((r, i) => i === 0 || rows[i - 1].week <= r.week));
  assert.ok('post' in rows[0] && data.pals.includes(rows[0].post.owner));
  assert.equal(rows.filter((r) => 'mine' in r).length, 4);
  assert.ok(rows.every((r) => !('mine' in r) || !privateGoal(r.mine)));
  const updated = { ...data.goals[1], updated: 9 };
  assert.equal(activity(data, [updated])[0].id, updated.id);
  assert.ok(!activity(data, [{ ...updated, groups: [] }]).some((r) => 'mine' in r));
});
test('profiles use only direct friend shares and posts from groups both people belong to', () => {
  const isolated = {
    ...data,
    groups: data.groups.map((g) => ({ ...g, members: g.members.filter((m) => m !== 'me') })),
  };
  assert.deepEqual(
    sharedUpdates(isolated).map((u) => u.post),
    data.direct,
  );
  assert.deepEqual(sharedUpdates({ ...isolated, friends: [] }), []);
  assert.ok(sharedUpdates(data).some((u) => u.post.owner === neighbor));
  assert.ok(
    !sharedUpdates({ ...data, groups: data.groups.slice(0, 1) }).some((u) => u.post.owner === neighbor),
  );
});
test('a request stays pending, grants no access and cannot be sent twice', () => {
  assert.ok(canAdd(data, neighbor));
  assert.ok(!canAdd(data, 'me') && !canAdd(data, 'unknown') && !canAdd(data, data.friends[0]));
  assert.ok(!canAdd({ ...data, groups: [] }, neighbor));
  const added = requestFriend(data, neighbor);
  assert.deepEqual(added.pending, [neighbor]);
  assert.equal(added.friends, data.friends);
  assert.equal(canAdd(added, neighbor), false);
  assert.equal(requestFriend(added, neighbor), added);
  assert.deepEqual(sharedUpdates(added), sharedUpdates(data));
  assert.deepEqual(added.pals, data.pals);
  assert.deepEqual(added.goals, data.goals);
});
