import { useState, type ReactNode } from 'react';
import { View } from 'react-native';
import { useSharedValue } from 'react-native-reanimated';
import { Icon } from './Artwork';
import type { Home } from './backend';
import type { Goal } from './data';
import { addDays } from './days';
import { Card } from './Deck';
import { didIt, groupRun, mayChange, periodOf, progress, runText, type GroupGoal } from './groupGoalRules';
import { Who } from './SharedPeople';
import { MyMarks } from './Tags';
import type { Marks } from './order';
import { isGoalColor, space as s, usePalette } from './theme';
import { Button, Label, Page, ui } from './ui';
import { dayOf, finishText, mondayOf } from './weeks';

// Dresses a group goal as a regular goal card.
export function groupCard(goal: GroupGoal, home: Home): Goal {
  const today = dayOf(new Date());
  const day = periodOf(goal, today, mondayOf(new Date()));
  const { counting, done } = progress(goal, day);
  const run = groupRun(goal, today, mondayOf(new Date()));
  return {
    id: goal.id,
    title: goal.title,
    target: goal.target,
    color: isGoalColor(goal.color) ? goal.color : 'moss',
    image: goal.photo?.uri ? goal.photo : undefined,
    fade: goal.fade,
    tag: goal.tag,
    pinned: goal.pinned,
    finish: goal.finishBy ? finishText(goal.finishBy, today) : undefined,
    pals: [],
    groups: [home.groups.find((g) => g.id === goal.group)?.name ?? 'Your group'],
    entries: [],
    group: {
      daily: goal.daily,
      done: didIt(goal, home.id, day),
      status: [run && runText(goal, run), `${done.length} of ${counting.length} done ${goal.daily ? 'today' : 'this week'}`]
        .filter(Boolean)
        .join(' · '),
    },
  };
}

export type GroupGoalActions = {
  open: (id: string) => void;
  check: (id: string) => void;
};
export function GroupGoalList({
  home,
  group,
  open,
  check,
  add,
}: GroupGoalActions & { home: Home; group: string; add: () => void }) {
  const c = usePalette();
  const still = useSharedValue(0);
  const goals = home.groupGoals.filter((g) => g.group === group);
  return (
    <View style={ui.block}>
      <Label kind="heading">Group goals</Label>
      {!goals.length && (
        <Label color={c.muted}>
          Do something together, like studying 30 minutes a day. The group streak grows when everyone does it.
        </Label>
      )}
      {goals.map((g) => (
        <Card
          key={g.id}
          g={groupCard(g, home)}
          list={false}
          still
          index={0}
          scroll={still}
          actions={{ open: () => open(g.id), check: () => check(g.id), edit: () => {}, audience: ({ pals, groups }) => ({ pals, groups }) }}
        />
      ))}
      {goals.length < 10 && <Button icon="add" label="Add a group goal" onPress={add} />}
    </View>
  );
}

export function GroupGoalPage({
  home,
  goal,
  busy,
  notice,
  back,
  mark,
  tags,
  organize,
  edit,
  remove,
}: {
  home: Home;
  goal: GroupGoal;
  busy: boolean;
  notice: ReactNode;
  back: () => void;
  mark: (day: string, yes: boolean) => void;
  // The tags you already use, and saving your own tag or pin.
  tags: string[];
  organize: (marks: Marks) => void;
  edit: () => void;
  remove: () => void;
}) {
  const c = usePalette();
  const still = useSharedValue(0);
  const [sure, ask] = useState(false);
  const today = dayOf(new Date());
  const day = periodOf(goal, today, mondayOf(new Date()));
  const yesterday = addDays(today, -1);
  const run = groupRun(goal, today, mondayOf(new Date()));
  const { counting, done } = progress(goal, day);
  const mine = didIt(goal, home.id, day);
  const word = goal.daily ? 'today' : 'this week';
  const waiting = counting.length - done.length;
  if (sure)
    return (
      <Page key="delete" title="Delete group goal" back={() => ask(false)}>
        <Label kind="title">Are you sure?</Label>
        <Label>“{goal.title}” will be deleted for everyone in the group. You can’t undo this.</Label>
        {run > 0 && <Label>The group will lose its streak of {runText(goal, run).replace(' in a row together', '')}.</Label>}
        {notice}
        <Button primary label="Keep goal" disabled={busy} onPress={() => ask(false)} />
        <Button label="Delete for everyone" disabled={busy} onPress={remove} />
      </Page>
    );
  return (
    <Page
      title="Group goal"
      back={back}
      action={mayChange(goal, home.id) && <Button compact icon="edit" label="Edit group goal" onPress={edit} />}
    >
      {notice}
      <Card
        g={groupCard(goal, home)}
        list={false}
        still
        bare
        index={0}
        scroll={still}
        actions={{ open: () => {}, check: () => {}, edit: () => {}, audience: ({ pals, groups }) => ({ pals, groups }) }}
      />
      <View style={ui.tight}>
        <Button
          primary={!mine}
          icon={mine ? 'check' : undefined}
          label={mine ? 'Done ' + word : 'I did it ' + word}
          disabled={busy || mine}
          onPress={() => mark(day, true)}
        />
        <View style={ui.wrap}>
          {mine && <Button label={'Undo ' + word} disabled={busy} onPress={() => mark(day, false)} />}
          {goal.daily && progress(goal, yesterday).counting.includes(home.id) && !didIt(goal, home.id, yesterday) && (
            <Button label="I did it yesterday too" disabled={busy} onPress={() => mark(yesterday, true)} />
          )}
        </View>
      </View>
      <View style={[ui.panel, ui.row, { backgroundColor: c.surface }]}>
        <Icon name="flame" color={run ? c.shared : c.muted} n={30} />
        <View style={ui.fill}>
          <Label kind="heading">{run ? runText(goal, run) : 'Start a group streak'}</Label>
          <Label kind="label" color={c.muted}>
            {!counting.length || waiting
              ? `It grows when everyone has done it${waiting ? `. Waiting for ${waiting} more ${word}` : ''}.`
              : `Everyone did it ${word}!`}
          </Label>
        </View>
      </View>
      <View style={ui.block}>
        <Label kind="heading">
          {done.length} of {counting.length} done {word}
        </Label>
        {goal.roster.map(({ person }) => {
          const counts = counting.includes(person);
          const did = didIt(goal, person, day);
          return (
            <View key={person} style={[ui.row, { gap: s.md }]}>
              <Who home={home} id={person} n={40} />
              {did && <Icon name="check" color={c.success} n={20} />}
              <Label kind="label" color={did ? c.success : c.muted}>
                {did ? 'Done' : counts ? 'Not yet' : goal.daily ? 'Starts tomorrow' : 'Starts next week'}
              </Label>
            </View>
          );
        })}
      </View>
      <MyMarks goal={goal} tags={tags} busy={busy} mark={organize} />
      {mayChange(goal, home.id) && <Button label="Delete group goal" disabled={busy} onPress={() => ask(true)} />}
    </Page>
  );
}
