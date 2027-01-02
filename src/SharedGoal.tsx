import { useContext, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeIn, FadeInRight, useReducedMotion } from 'react-native-reanimated';
import type { CheckIn, Home, SharedGoal } from './backend';
import { Artwork, Icon } from './Artwork';
import { responses } from './groupRules';
import { ReactionButton } from './Groups';
import { People } from './SharedPeople';
import { usePalette } from './theme';
import { Button, Label, Pressable, fadeIn, ui } from './ui';
import { targetFor, weekLabel, weeksAgo } from './weeks';

// The group you see someone's goal through, if it wasn't shared straight with you.
export const groupOf = (goal: SharedGoal, home: Home) =>
  goal.mine || goal.direct
    ? undefined
    : home.groups.find((g) => g.members.some((m) => m.id === goal.ownerId && m.goal === goal.id && !m.left));

export function Reactions({
  home,
  goal,
  entry,
  week,
}: {
  home: Home;
  goal: SharedGoal;
  entry: CheckIn;
  week: string;
}) {
  const c = usePalette();
  const { react } = useContext(People);
  const group = groupOf(goal, home);
  const all = group ? responses(group, goal.ownerId, entry.week) : (entry.reactions ?? {});
  const total = Object.keys(all).length;
  const ups = Object.values(all).filter((kind) => kind === 'upvote').length;
  if (goal.mine)
    return total ? (
      <Label kind="label" color={c.muted}>
        {ups} {ups === 1 ? 'upvote' : 'upvotes'} · {total - ups} asked for more proof
      </Label>
    ) : null;
  // A group settles its points, so older weeks there are closed.
  if (group ? weeksAgo(entry.week, week) > 1 : !goal.direct) return null;
  const own = all[home.id];
  return (
    <View style={ui.wrap}>
      {(['upvote', 'needs more proof'] as const).map((kind) => (
        <ReactionButton
          key={kind}
          label={kind === 'upvote' ? 'Upvote · ' + ups : 'Needs more proof · ' + (total - ups)}
          active={own === kind}
          press={() => react(goal, entry.week, own === kind ? null : kind)}
        />
      ))}
    </View>
  );
}

// One button per week. Tapping one opens what happened then.
export function Entries({ home, goal, week, check, earlier }: {
  home: Home;
  goal: SharedGoal;
  week: string;
  // Opens this week's check-in at next week's target.
  check: () => void;
  // From before the goal was daily, so they're only for reading.
  earlier?: boolean;
}) {
  const latest = goal.checkIns[0]?.week;
  // Follows the newest week until someone picks another. Null means all closed.
  const [picked, pick] = useState<string | null>();
  const open = picked === undefined ? (earlier ? null : latest) : picked;
  const entry = goal.checkIns.find((e) => e.week === open);
  // Pals can't see every earlier week, so theirs could name the wrong target.
  const target = goal.mine && entry && targetFor(earlier ? { ...goal, target: goal.otherTarget ?? '' } : goal, entry.week);
  const c = usePalette();
  const reduced = useReducedMotion();
  const words = entry && (
    <>
      <View>
        <Label kind="label" color={entry.met ? c.success : c.muted}>
          {entry.met ? 'Target met' : 'Target still in progress'}
        </Label>
        {!!target && <Label kind="heading">{target}</Label>}
      </View>
      <Label>{entry.text}</Label>
      <Label color={c.muted}>Next target · {entry.next}</Label>
    </>
  );
  return (
    <View style={ui.block}>
      <Label kind="heading">{earlier ? 'Earlier weekly check-ins' : 'Check-ins'}</Label>
      {!latest && (
        <Label color={c.muted}>
          {goal.mine ? 'Your first check-in will appear here.' : 'No check-ins to show yet.'}
        </Label>
      )}
      <View style={ui.wrap}>
        {goal.checkIns.map((e) => (
          <Button
            key={e.week}
            label={weekLabel(e.week, week)}
            selected={e.week === open}
            primary={e.week === open}
            onPress={() => pick(e.week === open ? null : e.week)}
          />
        ))}
      </View>
      {entry && (
        <Animated.View
          key={entry.week}
          entering={FadeIn.duration(180)}
          style={[ui.panel, { backgroundColor: c.surface }]}
        >
          {entry.photo?.uri && (
            <View style={ui.picture}>
              <Animated.View
                entering={
                  reduced
                    ? FadeIn.duration(200)
                    : FadeInRight.duration(220).withInitialValues({ transform: [{ translateX: 32 }] })
                }
                style={StyleSheet.absoluteFill}
              >
                <Artwork picture={entry.photo} />
              </Animated.View>
            </View>
          )}
          {/* Only this week can still change. */}
          {goal.mine && !earlier && entry.week === week ? (
            <Pressable accessibilityRole="button" accessibilityLabel="Edit this check-in" onPress={check} style={ui.row}>
              <View style={[ui.fill, ui.tight]}>{words}</View>
              <Icon name="right" color={c.muted} n={20} />
            </Pressable>
          ) : (
            words
          )}
          <Reactions home={home} goal={goal} entry={entry} week={week} />
        </Animated.View>
      )}
    </View>
  );
}

// All means every pal, including ones added later.
export type Audience = { pals: string[]; groups: string[]; all?: boolean };
// Who a new goal starts out shared with.
export function Sharing({
  home,
  value,
  set,
  daily,
}: {
  home: Home;
  value: Audience;
  set: (next: Audience) => void;
  daily?: boolean;
}) {
  const c = usePalette();
  const everyone = !!value.all;
  const alone = !everyone && !value.pals.length && !value.groups.length;
  const toggle = (list: string[], id: string) =>
    list.includes(id) ? list.filter((other) => other !== id) : [...list, id];
  return (
    <View style={ui.block}>
      <Label kind="heading">Who can see this goal?</Label>
      <View style={ui.tight}>
        {/* The new key makes it fade in each time it switches. */}
        <Animated.View key={everyone ? 'everyone' : 'me'} entering={fadeIn()}>
          <Button
            icon={everyone ? 'people' : 'lock'}
            label={everyone ? 'All pals' : 'Only me'}
            primary={alone || everyone}
            selected={alone || everyone}
            onPress={() => set({ all: alone, pals: alone ? home.pals.map((pal) => pal.id) : [], groups: [] })}
          />
        </Animated.View>
        {(alone || everyone) && (
          <Label kind="label" color={c.muted}>
            {alone
              ? 'Tap to share with all pals instead.'
              : 'Pals you add later will see it too. Tap to keep it to yourself instead.'}
          </Label>
        )}
      </View>
      {home.pals.length > 0 && (
        <>
          <Label>Pals</Label>
          <View style={ui.wrap}>
            {home.pals.map(({ id, name }) => {
              const selected = value.pals.includes(id);
              return (
                <Button
                  key={id}
                  label={name}
                  selected={selected}
                  primary={selected}
                  icon={selected ? 'check' : undefined}
                  onPress={() => set({ ...value, all: false, pals: toggle(value.pals, id) })}
                />
              );
            })}
          </View>
        </>
      )}
      {home.groups.length > 0 && <Label>Groups</Label>}
      {daily && home.groups.length > 0 && (
        <Label color={c.muted}>Daily goals stay out of group rankings.</Label>
      )}
      {(daily ? [] : home.groups).map(({ id, name, members }) => {
        const selected = value.groups.includes(id);
        const current = home.goals.find((g) => g.id === members.find((m) => m.id === home.id)?.goal);
        return (
          <View key={id} style={ui.tight}>
            <Button
              label={name}
              selected={selected}
              primary={selected}
              icon={selected ? 'check' : undefined}
              onPress={() => set({ ...value, groups: toggle(value.groups, id) })}
            />
            {selected && current && (
              <Label kind="label" color={c.muted}>
                This replaces “{current.title}” there. You compete with one goal in each group.
              </Label>
            )}
          </View>
        );
      })}
      {!home.pals.length && !home.groups.length && !everyone && (
        <Label color={c.muted}>Once friends join, you can share it with them.</Label>
      )}
    </View>
  );
}
