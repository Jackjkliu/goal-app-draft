import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mayVote, nextPalStreak, scoreWeek, validated, visibleTo} from '../src/rules.ts';
import {wrapGoal, writeTime} from '../src/lines.ts';

test('private and removed groups cannot read history', () => {
  const audience = {pals:[], groups:['six']};
  assert.ok(visibleTo(audience,'a',['six']));
  audience.groups.pop();
  assert.ok(!visibleTo(audience,'a',['six']));
});
test('validation excludes self and uses half of respondents', () => {
  const members = ['a','b','c','d'];
  assert.ok(!validated(members,'a',{a:'upvote',b:'upvote'}));
  assert.ok(validated(members,'a',{b:'upvote',c:'needs more proof'}));
  assert.ok(validated(['a','b'],'a',{b:'upvote'}));
});
test('voting and mutual streak', () => {
  assert.ok(!mayVote(['a','b'],'a','b'));
  assert.ok(!mayVote(['a','b','c'],'a','a'));
  assert.ok(mayVote(['a','b','c'],'a','b'));
  assert.equal(nextPalStreak(2,true,true),3);
  assert.equal(nextPalStreak(2,true,false),0);
});
test('short and maximum length goals, including unbroken words', () => {
  for (const goal of ['Run my first half marathon','word '.repeat(27)+'first','W'.repeat(140)]) {
    const lines = wrapGoal(goal,16,s=>s.length);
    assert.equal(lines.join('').replaceAll(' ',''),goal.replaceAll(' ',''));
    assert.ok(lines.every(s=>s.length <= 16));
    assert.ok(writeTime(goal.length) >= 1500 && writeTime(goal.length) <= 3000);
  }
});

const week = {member:'a',groupSize:6,checkedIn:true,targetValidated:true,reactions:[],winners:[]};
test.skip('both tied winners', () => {
  for (const member of ['a','b']) assert.equal(scoreWeek({...week,member,winners:['a','b']}),35);
});
test.skip('two-person group', () => assert.equal(scoreWeek({...week,groupSize:2,reactions:['upvote']}),30));
test.skip('missed check-in', () => assert.equal(scoreWeek({...week,checkedIn:false,targetValidated:false}),0));
test.skip('needs more proof', () => assert.equal(scoreWeek({...week,targetValidated:false,reactions:['needs more proof']}),10));
