import type { ReactNode } from 'react';
import { Platform, View } from 'react-native';
import Animated, { useAnimatedScrollHandler, useSharedValue } from 'react-native-reanimated';
import type { Home, SharedGoal } from './backend';
import { Icon } from './Artwork';
import type { Goal } from './data';
import { Card, type Actions } from './Deck';
import { feed, isNewCheckIn, type Seen } from './news';
import { goals as colors, goalText, radius, space as s, usePalette } from './theme';
import { Button, Label, Pressable, TabTitle, fadeIn, ui } from './ui';
import { streak, streakRisk, targetFor, weekLabel, weeksAgo } from './weeks';

export const colorOf = (goal: { color: string }) =>
  goal.color in colors ? (goal.color as Goal['color']) : 'moss';
export const palNames = (goal: SharedGoal, home: Home) =>
  home.pals.filter((p) => goal.sharedWith.includes(p.id)).map((p) => p.name);

// The card stack was designed around the preview's goals. This fits a real one to it.
const asCard = (goal: SharedGoal, home: Home, week: string): Goal => ({
  id: goal.id,
  title: goal.title,
  target: targetFor(goal, week),
  color: colorOf(goal),
  pals: palNames(goal, home),
  groups: [],
  entries: goal.checkIns.map((entry) => ({ ...entry, week: weeksAgo(entry.week, week) })),
});

// Stands in for a photo until people can add one.
function Initial({ name, n = 44 }: { name: string; n?: number }) {
  const all = Object.values(colors);
  const letters = [...name];
  const pick = letters.reduce((sum, letter) => sum + letter.codePointAt(0)!, 0) % all.length;
  return (
    <View
      aria-hidden
      style={{
        width: n,
        height: n,
        borderRadius: n / 2,
        backgroundColor: all[pick],
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0,
      }}
    >
      <Label kind={n > 60 ? 'title' : 'heading'} color={goalText}>
        {letters[0]?.toUpperCase()}
      </Label>
    </View>
  );
}

function Tab({ title, actions, children }: { title: string; actions: ReactNode; children: ReactNode }) {
  return (
    <Animated.View entering={fadeIn()} style={ui.fill}>
      <View style={[ui.header, ui.row]}>
        <View style={ui.fill}>
          <TabTitle>{title}</TabTitle>
        </View>
        {actions}
      </View>
      {children}
    </Animated.View>
  );
}

export function StreakRisk({ text }: { text: string }) {
  const c = usePalette();
  return (
    <View
      accessibilityRole="alert"
      style={[ui.panel, ui.row, { backgroundColor: c.surface, alignItems: 'flex-start' }]}
    >
      <Icon name="flame" color={c.personal} n={24} />
      <View style={ui.fill}>
        <Label>{text}</Label>
      </View>
    </View>
  );
}

export function Audience({ goal, home, hint }: { goal: SharedGoal; home: Home; hint?: boolean }) {
  const c = usePalette();
  const names = palNames(goal, home);
  const onlyYou = hint && home.pals.length ? 'Only you. Open to share' : 'Only you';
  return (
    <View style={ui.row}>
      <Icon name={!goal.mine || names.length ? 'people' : 'lock'} color={c.muted} n={16} />
      <Label kind="label" color={c.muted}>
        {!goal.mine ? goal.owner + '’s goal' : names.length ? 'Shared with ' + names.join(', ') : onlyYou}
      </Label>
    </View>
  );
}

function NoGoals({ home, week, add }: { home: Home; week: string; add: () => void }) {
  const c = usePalette();
  const risk = streakRisk(home.weeks, week);
  return (
    <View style={ui.block}>
      {risk && <StreakRisk text={risk} />}
      <Label color={c.muted}>Add a goal you want to keep going on. It stays private until you share it.</Label>
      <Button primary label={home.weeks.length ? 'Add a goal' : 'Add your first goal'} onPress={add} />
    </View>
  );
}

type Props = {
  home: Home;
  week: string;
  username: string;
  open: (id: string) => void;
  settings: () => void;
};

export function GoalsTab({
  home,
  week,
  username,
  seen,
  top,
  open,
  check,
  add,
  settings,
  me,
}: Props & {
  seen: Seen;
  top: ReactNode;
  check: (id: string) => void;
  add: () => void;
  me: () => void;
}) {
  const c = usePalette();
  return (
    <Tab
      title="Goals"
      actions={
        <>
          <Button compact icon="settings" label="Settings" onPress={settings} />
          <Button compact primary icon="add" label="Add goal" onPress={add} />
        </>
      }
    >
      <Animated.ScrollView contentContainerStyle={[ui.content, { gap: s.lg }]}>
        {top}
        {!home.goals.some((g) => g.mine) && <NoGoals home={home} week={week} add={add} />}
        <View style={ui.row}>
          <View style={ui.fill}>
            <Label kind="heading">Latest updates</Label>
          </View>
          <Button label="My goals" icon="me" onPress={me} />
        </View>
        {!home.goals.length && (
          <Label color={c.muted}>Check-ins from you and your pals will appear here.</Label>
        )}
        {feed(home.goals, seen, week).map((g) => {
          const latest = g.checkIns[0];
          const isNew = !g.mine && isNewCheckIn(latest, seen[g.id]);
          const target = targetFor(g, week);
          return (
            <View key={g.id} style={[ui.panel, { backgroundColor: c.surface }]}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={'Open ' + g.title + (isNew ? ', new check-in' : '')}
                onPress={() => open(g.id)}
                style={{ gap: s.md }}
              >
                <View style={ui.row}>
                  <Initial name={g.mine ? username : g.owner} n={40} />
                  <View style={ui.fill}>
                    <Label>{g.mine ? 'You' : g.owner}</Label>
                    <Audience goal={g} home={home} hint />
                  </View>
                  {isNew && (
                    <View
                      style={{
                        backgroundColor: c.text,
                        borderRadius: radius.pill,
                        paddingHorizontal: s.md,
                        paddingVertical: s.xs,
                        flexShrink: 0,
                      }}
                    >
                      <Label kind="label" color={c.bg}>
                        New
                      </Label>
                    </View>
                  )}
                </View>
                <View
                  style={[
                    ui.row,
                    { minHeight: 44, borderLeftWidth: 4, borderColor: colors[colorOf(g)], paddingLeft: s.md },
                  ]}
                >
                  <View style={ui.fill}>
                    <Label kind="heading" lines={3}>
                      {g.title}
                    </Label>
                  </View>
                  <Icon name="right" color={c.muted} n={18} />
                </View>
                {latest && (
                  <View style={{ gap: s.xs }}>
                    <Label kind="label" color={latest.met ? c.success : c.muted}>
                      {weekLabel(latest.week, week)} · {latest.met ? 'Target met' : 'Target still in progress'}
                    </Label>
                    <Label lines={3}>{latest.text}</Label>
                  </View>
                )}
                {!!target && (
                  <Label color={c.muted} lines={2}>
                    This week · {target}
                  </Label>
                )}
              </Pressable>
              {g.mine && (
                <Button
                  label={latest?.week === week ? 'Edit check-in' : 'Check in'}
                  onPress={() => check(g.id)}
                />
              )}
            </View>
          );
        })}
      </Animated.ScrollView>
    </Tab>
  );
}

export function MeTab({
  home,
  week,
  username,
  list,
  change,
  open,
  check,
  edit,
  add,
  settings,
  network,
}: Props & {
  list: boolean;
  change: () => void;
  check: (id: string) => void;
  edit: (id: string) => void;
  add: () => void;
  network: () => void;
}) {
  const c = usePalette();
  const scroll = useSharedValue(0);
  const handler = useAnimatedScrollHandler((e) => {
    scroll.value = e.contentOffset.y;
  });
  const cards = home.goals.filter((g) => g.mine).map((g) => asCard(g, home, week));
  const actions: Actions = {
    open: (g) => open(g.id),
    check: (g) => check(g.id),
    edit: (g) => edit(g.id),
    audience: (g) => g.pals.join(', ') || 'Only you',
  };
  const count = streak(home.weeks, week);
  return (
    <Tab
      title="Me"
      actions={
        <>
          <Button compact icon="settings" label="Settings" onPress={settings} />
          <Button compact primary icon="add" label="Add goal" onPress={add} />
        </>
      }
    >
      <Animated.ScrollView
        key={String(list)}
        onScroll={Platform.OS === 'web' ? undefined : handler}
        scrollEventThrottle={16}
        removeClippedSubviews={false}
        contentContainerStyle={{ paddingHorizontal: s.side, paddingBottom: s.wide, gap: s.lg }}
      >
        <View style={[ui.row, { gap: s.md }]}>
          <Initial name={username} n={76} />
          <View style={ui.fill}>
            <Label kind="title" lines={2}>
              {username}
            </Label>
            <Pressable
              accessibilityRole="button"
              onPress={network}
              style={{ minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' }}
            >
              <Label color={c.muted}>
                {home.pals.length} {home.pals.length === 1 ? 'pal' : 'pals'}
              </Label>
            </Pressable>
          </View>
        </View>
        <View style={ui.row}>
          <Icon name="flame" n={30} color={c.personal} />
          <View style={ui.fill}>
            <Label kind="label" color={c.muted}>
              Your streak
            </Label>
            <Label kind="heading">
              {count} {count === 1 ? 'week' : 'weeks'}
            </Label>
          </View>
          {!!cards.length && (
            <Button
              compact
              label={list ? 'Show stack' : 'Show list'}
              icon={list ? 'stack' : 'list'}
              onPress={change}
            />
          )}
        </View>
        {!cards.length && <NoGoals home={home} week={week} add={add} />}
        {cards.map((g, i) => (
          <Card key={g.id} g={g} index={i} scroll={scroll} list={list} actions={actions} />
        ))}
      </Animated.ScrollView>
    </Tab>
  );
}

export function NetworkTab({
  home,
  week,
  notice,
  busy,
  open,
  invite,
  settings,
}: Omit<Props, 'username'> & { notice: ReactNode; busy: boolean; invite: () => void }) {
  const c = usePalette();
  return (
    <Tab
      title="Network"
      actions={<Button compact icon="settings" label="Settings" onPress={settings} />}
    >
      <Animated.ScrollView contentContainerStyle={ui.content}>
        {notice}
        <View style={ui.block}>
          <Label kind="title">Pals · {home.pals.length}</Label>
          {!home.pals.length && (
            <Label color={c.muted}>
              Send your invite link to a friend or a group chat. Everyone who joins will appear here.
            </Label>
          )}
          {home.pals.map((pal) => {
            const theirs = home.goals.filter((g) => g.ownerId === pal.id);
            const active = new Set(theirs.flatMap((g) => g.checkIns.map((entry) => entry.week)));
            const together = streak(home.weeks.filter((w) => active.has(w)), week);
            return (
              <View key={pal.id} style={[ui.panel, { backgroundColor: c.surface }]}>
                <View style={ui.row}>
                  <Initial name={pal.name} n={52} />
                  <View style={[ui.fill, { gap: s.xs }]}>
                    <Label>{pal.name}</Label>
                    <View style={ui.row}>
                      <Icon name="flame" color={c.shared} n={18} />
                      <Label kind="label" color={c.shared}>
                        {together} {together === 1 ? 'week' : 'weeks'} together
                      </Label>
                    </View>
                  </View>
                </View>
                {theirs.map((g) => (
                  <Pressable
                    key={g.id}
                    accessibilityRole="button"
                    accessibilityLabel={'Open ' + g.title}
                    onPress={() => open(g.id)}
                    style={[
                      ui.row,
                      { minHeight: 44, borderLeftWidth: 4, borderColor: colors[colorOf(g)], paddingLeft: s.md },
                    ]}
                  >
                    <View style={ui.fill}>
                      <Label lines={2}>{g.title}</Label>
                    </View>
                    <Icon name="right" color={c.muted} n={18} />
                  </Pressable>
                ))}
                {!theirs.length && (
                  <Label kind="label" color={c.muted}>
                    Hasn’t shared a goal with you yet.
                  </Label>
                )}
              </View>
            );
          })}
        </View>
        <Button primary label="Invite friends" disabled={busy} onPress={invite} />
      </Animated.ScrollView>
    </Tab>
  );
}
