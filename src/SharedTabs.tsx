import { useState, type ReactNode } from 'react';
import { Platform, ScrollView, View } from 'react-native';
import Animated, { useAnimatedScrollHandler, useSharedValue } from 'react-native-reanimated';
import type { Home, SharedGoal } from './backend';
import { Artwork, Icon } from './Artwork';
import type { Goal } from './data';
import { Card, type Actions, Visibility } from './Deck';
import { DailyTag, ProudDay } from './DailyGoal';
import { dayRun } from './days';
import { groupCard, type GroupGoalActions } from './GroupGoals';
import { groupRun } from './groupGoalRules';
import { arrange, tagsOf, type Marks, type Sort } from './order';
import { useReorder } from './Reveal';
import { Room } from './Room';
import { myPlants } from './roomRules';
import { SortBar } from './Tags';
import { feed, isNewCheckIn, latestNews, type Seen } from './news';
import { Bell, Switcher, NewTag } from './NetworkUI';
import { Identity } from './ProfileEditor';
import { Reactions, groupOf } from './SharedGoal';
import { Who, ZoomFace } from './SharedPeople';
import { cardColor, isGoalColor, radius, space as s, usePalette, usePreferences } from './theme';
import { Button, Label, Pressable, TabTitle, fadeIn, ui } from './ui';
import { checkInText, dayOf, finishText, missedWeek, streak, streakRisk, targetFor, weekLabel, weeksAgo } from './weeks';

export const colorOf = (goal: { color: string }): Goal['color'] => (isGoalColor(goal.color) ? goal.color : 'moss');
// The pals and groups that can see one of your goals.
export const viewers = (goal: SharedGoal, home: Home) => ({
  pals: home.pals.filter((p) => goal.sharedWith.includes(p.id)).map((p) => p.name),
  groups: home.groups
    .filter((g) => g.members.some((m) => m.id === home.id && m.goal === goal.id) || g.dailies.some((d) => d.goal === goal.id))
    .map((g) => g.name),
});
export function audience(goal: SharedGoal, home: Home) {
  const { pals, groups } = viewers(goal, home);
  return [...pals, ...groups];
}

export const doneToday = (goal: SharedGoal) => !!goal.days?.some((d) => d.day === dayOf(new Date()));

// The card stack was designed around the preview's goals. This fits a real one to it.
const asCard = (goal: SharedGoal, home: Home, week: string): Goal => ({
  id: goal.id,
  title: goal.title,
  target: goal.daily ? goal.target : targetFor(goal, week),
  daily: goal.daily
    ? { done: doneToday(goal), run: dayRun((goal.days ?? []).map((d) => d.day), dayOf(new Date())) }
    : undefined,
  color: colorOf(goal),
  finish: goal.finishBy ? finishText(goal.finishBy, dayOf(new Date())) : undefined,
  image: goal.photo?.uri ? goal.photo : undefined,
  fade: goal.fade,
  tag: goal.tag,
  pinned: goal.pinned,
  ...viewers(goal, home),
  entries: goal.checkIns.map(({ photo: _, reactions: __, ...entry }) => ({ ...entry, week: weeksAgo(entry.week, week) })),
});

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
  const names = viewers(goal, home);
  if (goal.mine && (names.pals.length || names.groups.length))
    return <Visibility {...names} ink={c.muted} lead="Shared with " />;
  const onlyYou = hint && (home.pals.length || home.groups.length) ? 'Only you. Open to share' : 'Only you';
  return (
    <View style={ui.row}>
      <Icon name={goal.mine ? 'lock' : 'people'} color={c.muted} n={16} />
      <Label kind="label" color={c.muted}>
        {goal.mine ? onlyYou : goal.owner + '’s goal'}
      </Label>
    </View>
  );
}

// Shown once a weekly goal has gone more than a week without a check-in. Pals only see it
// if its owner wants them to.
export function Slipped({ goal, home, nudge }: { goal: SharedGoal; home: Home; nudge: (goal: SharedGoal) => void }) {
  const c = usePalette();
  if (!missedWeek(goal, dayOf(new Date()))) return null;
  if (!goal.mine)
    return goal.direct && goal.nudgeMe && !goal.muted ? (
      <View style={ui.tight}>
        <Label>Could use a nudge</Label>
        <Button label={'Nudge ' + goal.owner} onPress={() => nudge(goal)} />
      </View>
    ) : null;
  return (
    <View style={ui.tight}>
      <Label>It’s been over a week. Pick it back up?</Label>
      {goal.nudgeMe && viewers(goal, home).pals.length > 0 && (
        <Label kind="label" color={c.muted}>
          Pals you share it with see that it could use a nudge.
        </Label>
      )}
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
  nudge,
  add,
  settings,
  me,
}: Props & {
  seen: Seen;
  top: ReactNode;
  check: (id: string) => void;
  nudge: (goal: SharedGoal) => void;
  add: () => void;
  me: () => void;
}) {
  const c = usePalette();
  return (
    <Tab
      title="Goals"
      actions={
        <>
          <Bell />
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
          const isNew = !g.mine && !g.muted && isNewCheckIn(latestNews(g), seen[g.id]);
          const target = g.daily ? '' : targetFor(g, week);
          const proud = g.days?.find((d) => d.shared);
          const when = g.mine && checkInText(g, week, dayOf(new Date()));
          return (
            <View key={g.id} style={[ui.panel, { backgroundColor: c.surface }]}>
              <View style={ui.row}>
                <Who home={home} id={g.ownerId} n={40}>
                  <View style={ui.fill}>
                    <Label>{g.mine ? 'You' : g.owner}</Label>
                    {g.mine ? (
                      <Audience goal={g} home={home} hint />
                    ) : (
                      <Label kind="label" color={c.muted}>
                        {groupOf(g, home)?.name ?? 'Shared with you'}
                      </Label>
                    )}
                  </View>
                </Who>
                {isNew && <NewTag />}
                {g.muted && <Label kind="label" color={c.muted}>Muted</Label>}
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={'Open ' + g.title + (isNew ? (g.daily ? ', new day' : ', new check-in') : '')}
                onPress={() => open(g.id)}
                style={{ gap: s.md }}
              >
                <View
                  style={[
                    ui.row,
                    { minHeight: 44, borderLeftWidth: 4, borderColor: cardColor(g.color), paddingLeft: s.md },
                  ]}
                >
                  <View style={ui.fill}>
                    <Label kind="heading" lines={3}>
                      {g.title}
                    </Label>
                  </View>
                  {g.daily && <DailyTag />}
                  <Icon name="right" color={c.muted} n={18} />
                </View>
                {proud && <ProudDay entry={proud} />}
                {latest?.photo?.uri && (
                  <View style={ui.picture}>
                    <Artwork picture={latest.photo} />
                  </View>
                )}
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
                {when && <Label color={c.muted}>{when}</Label>}
              </Pressable>
              {latest && <Reactions home={home} goal={g} entry={latest} week={week} />}
              <Slipped goal={g} home={home} nudge={nudge} />
              {!g.mine && g.ideasOpen && <Button label="Suggest an idea" onPress={() => open(g.id)} />}
              {g.mine && (
                <Button
                  icon={g.daily && doneToday(g) ? 'check' : undefined}
                  label={
                    g.daily
                      ? doneToday(g)
                        ? 'Done today'
                        : 'I did it today'
                      : latest?.week === week
                        ? 'Edit check-in'
                        : 'Check in'
                  }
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

// One of the four numbers under your name, two to a row.
function Stat({ icon, color, label, private: hidden, value, detail }: {
  icon: 'flame' | 'trophy';
  color: string;
  label: string;
  private?: boolean;
  value?: string;
  detail?: string;
}) {
  const c = usePalette();
  return (
    <View style={[ui.row, ui.fill]}>
      <Icon name={icon} n={30} color={color} />
      <View style={{ flex: 1 }}>
        <View style={[ui.row, { gap: 4 }]}>
          {hidden && <Icon name="lock" n={14} color={c.muted} />}
          <Label kind="label" lines={1} color={c.muted}>
            {label}
          </Label>
        </View>
        {value && <Label kind="heading">{value}</Label>}
        {detail && (
          <Label kind="label" lines={value ? 1 : 2} color={c.muted}>
            {detail}
          </Label>
        )}
      </View>
    </View>
  );
}
const times = (n: number, one: string) => n + ' ' + one + (n === 1 ? '' : 's');

// One page per daily goal, longest run first. Only one shows at a time, and swiping up or
// down moves to the next.
const line = 72;
function DailyStreaks({ home, week }: { home: Home; week: string }) {
  const c = usePalette();
  const [at, setAt] = useState(0);
  const today = dayOf(new Date());
  const runs = [
    ...home.goals
      .filter((g) => g.mine && g.daily)
      .map((g) => ({ id: g.id, title: g.title, run: dayRun((g.days ?? []).map((d) => d.day), today) })),
    ...home.groupGoals.filter((g) => g.daily).map((g) => ({ id: g.id, title: g.title, run: groupRun(g, today, week) })),
  ].sort((a, b) => b.run - a.run);
  const shown = Math.min(at, runs.length - 1);
  if (!runs.length)
    return <Stat icon="flame" color={c.muted} label="Daily streak" detail="No daily goals yet" />;
  return (
    <View style={[ui.row, ui.fill]}>
      <ScrollView
        testID="daily-streaks"
        accessibilityLabel={'Daily streaks, ' + (shown + 1) + ' of ' + runs.length}
        nestedScrollEnabled
        pagingEnabled
        showsVerticalScrollIndicator={false}
        scrollEventThrottle={32}
        onScroll={(e) => setAt(Math.max(0, Math.round(e.nativeEvent.contentOffset.y / line)))}
        style={{ flex: 1, height: line }}
      >
        {runs.map(({ id, title, run }) => (
          <View key={id} style={{ height: line, flexDirection: 'row' }}>
            <Stat icon="flame" color={c.daily} label="Daily streak" value={times(run, 'day')} detail={title} />
          </View>
        ))}
      </ScrollView>
      {runs.length > 1 && (
        <View aria-hidden style={{ gap: 4, marginRight: s.md }}>
          {runs.slice(0, 6).map(({ id }, i) => (
            <View
              key={id}
              style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: c.text, opacity: i === Math.min(shown, 5) ? 1 : 0.3 }}
            />
          ))}
        </View>
      )}
    </View>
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
  profile,
  coach,
  together,
  sort,
  setSort,
  organize,
}: Props & {
  sort: Sort;
  setSort: (sort: Sort) => void;
  organize: (goal: string, marks: Marks) => void;
  // For the goals you share with a whole group.
  together: GroupGoalActions;
  profile: () => void;
  coach?: () => void;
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
  const shared = home.groupGoals.map((g) => groupCard(g, home));
  const all = [...cards, ...shared];
  const ordered = useReorder(arrange(all, sort));
  const [from, setFrom] = useState(0);
  const actions: Actions = {
    open: (g) => (g.group ? together : { open }).open(g.id),
    check: (g) => (g.group ? together : { check }).check(g.id),
    edit: (g) => edit(g.id),
    pin: (g) => organize(g.id, { pinned: !g.pinned }),
    audience: ({ pals, groups }) => ({ pals, groups }),
  };
  const me = home.people[home.id] ?? { name: username };
  const cozy = usePreferences().settings.view === 'Cozy';
  const stats = (
    <View style={[ui.tight, { paddingBottom: s.sm }]}>
      <View style={ui.row}>
        <Stat icon="flame" color={c.shared} label="Public streak" value={times(streak(home.streaks.shared, week), 'week')} />
        <Stat private icon="flame" color={c.personal} label="Private streak" value={times(streak(home.streaks.private, week), 'week')} />
      </View>
      <View style={[ui.row, { minHeight: line }]}>
        <DailyStreaks home={home} week={week} />
        <Stat
          icon="trophy"
          color={home.reached ? c.trophy : c.muted}
          label="Goals reached"
          value={times(home.reached, 'time')}
          detail="All time"
        />
      </View>
    </View>
  );
  return (
    <Tab
      title="Me"
      actions={
        <>
          <Bell />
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
        {/* In Cozy the room comes first, and the numbers wait below the goals. */}
        {cozy && <Room plants={myPlants(home.goals, week)} open={open} />}
        <View style={ui.tight}>
          <Identity
            data={{ ...me, username, goals: cards, friends: home.pals }}
            face={<ZoomFace person={me} n={76} />}
            word="pal"
            friends={network}
          />
          <View style={ui.row}>
            <View style={ui.fill}>
              <Button label="Edit profile" icon="edit" onPress={profile} />
            </View>
            {all.length > 0 && (
              <Button
                compact
                label={list ? 'Show stack' : 'Show list'}
                icon={list ? 'stack' : 'list'}
                onPress={change}
              />
            )}
          </View>
        </View>
        {!cozy && stats}
        {coach && <Button label="Think through a new goal" onPress={coach} />}
        {!cards.length && <NoGoals home={home} week={week} add={add} />}
        {all.length > 1 && <SortBar sort={sort} set={setSort} tagged={tagsOf(all).length > 0} />}
        <Animated.View onLayout={(e) => setFrom(e.nativeEvent.layout.y)} style={[ui.block, ordered.style]}>
          {ordered.items.map((g, i) => (
            <Card key={g.id} g={g} index={i} from={from} scroll={scroll} list={list} actions={actions} />
          ))}
        </Animated.View>
        {cozy && stats}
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
  part,
  setPart,
  groups,
  nudge,
  answer,
  choose,
}: Omit<Props, 'username'> & {
  notice: ReactNode;
  busy: boolean;
  invite: () => void;
  part: string;
  setPart: (part: string) => void;
  groups: ReactNode;
  nudge: (pal: string) => void;
  answer: (person: string, yes: boolean) => void;
  // Set when someone in your groups could become a pal.
  choose?: () => void;
}) {
  const c = usePalette();
  return (
    <Tab
      title="Network"
      actions={
        <>
          <Bell />
          <Button compact icon="settings" label="Settings" onPress={settings} />
        </>
      }
    >
      <View style={{ paddingHorizontal: s.side, paddingBottom: s.sm }}>
        <Switcher options={['Friends', 'Groups']} value={part} select={setPart} />
      </View>
      <Animated.ScrollView key={part} contentContainerStyle={ui.content}>
        {notice}
        {part === 'Groups' ? (
          groups
        ) : (
          <>
        {home.requests.map(({ id, name }) => (
          <View key={id} style={[ui.panel, { backgroundColor: c.surface }]}>
            <Label kind="heading">{name} wants to be your pal</Label>
            <Label color={c.muted}>Pals can nudge each other and share goals. You choose what to share.</Label>
            <View style={ui.wrap}>
              <Button primary label={'Accept ' + name} disabled={busy} onPress={() => answer(id, true)} />
              <Button label="No thanks" disabled={busy} onPress={() => answer(id, false)} />
            </View>
          </View>
        ))}
        <View style={ui.block}>
          <View style={ui.row}>
            <View style={ui.fill}>
              <Label kind="title">Pals · {home.pals.length}</Label>
            </View>
            {choose && <Button label="Choose a pal" onPress={choose} />}
          </View>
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
                <Who home={home} id={pal.id} n={52} fill={false}>
                  <View style={[ui.fill, { gap: s.xs }]}>
                    <Label>{pal.name}</Label>
                    <View style={ui.row}>
                      <Icon name="flame" color={c.shared} n={18} />
                      <Label kind="label" color={c.shared}>
                        {together} {together === 1 ? 'week' : 'weeks'} together
                      </Label>
                    </View>
                  </View>
                </Who>
                {theirs.map((g) => (
                  <Pressable
                    key={g.id}
                    accessibilityRole="button"
                    accessibilityLabel={'Open ' + g.title}
                    onPress={() => open(g.id)}
                    style={[
                      ui.row,
                      { minHeight: 44, borderLeftWidth: 4, borderColor: cardColor(g.color), paddingLeft: s.md },
                    ]}
                  >
                    <View style={ui.fill}>
                      <Label lines={2}>{g.title}</Label>
                    </View>
                    {g.daily && <DailyTag />}
                    <Icon name="right" color={c.muted} n={18} />
                  </Pressable>
                ))}
                {!theirs.length && (
                  <Label kind="label" color={c.muted}>
                    Hasn’t shared a goal with you yet.
                  </Label>
                )}
                <View style={ui.wrap}>
                  <Button label={'Nudge ' + pal.name} onPress={() => nudge(pal.id)} />
                </View>
              </View>
            );
          })}
        </View>
        <Button primary label="Invite friends" disabled={busy} onPress={invite} />
          </>
        )}
      </Animated.ScrollView>
    </Tab>
  );
}

export function FriendList({ home }: { home: Home }) {
  const c = usePalette();
  return (
    <View style={ui.block}>
      {home.pals.map(({ id, name }) => (
        <Who key={id} home={home} id={id} fill={false}>
          <View style={ui.fill}>
            <Label>{name}</Label>
          </View>
          <Icon name="right" color={c.muted} n={16} />
        </Who>
      ))}
      {!home.pals.length && <Label color={c.muted}>Friends who join with your link will appear here.</Label>}
    </View>
  );
}

// What someone's profile shows: each goal you can see, with its latest check-in.
export function TheirGoals({ home, id, week, open, nudge }: {
  home: Home;
  id: string;
  week: string;
  open: (goal: string) => void;
  nudge: (goal: SharedGoal) => void;
}) {
  const c = usePalette();
  const goals = home.goals.filter((g) => g.ownerId === id);
  if (!goals.length) return <Label color={c.muted}>No goals shared with you yet.</Label>;
  return goals.map((g) => {
    const latest = g.checkIns[0];
    const proud = g.days?.find((d) => d.shared);
    return (
      <View key={g.id} style={[ui.panel, { backgroundColor: c.surface }]}>
        <Label kind="label" color={c.muted}>
          {groupOf(g, home)?.name ?? 'Shared with you'}
          {latest ? ' · ' + weekLabel(latest.week, week) : ''}
        </Label>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={'Open ' + g.title}
          onPress={() => open(g.id)}
          style={[ui.row, { minHeight: 44, borderLeftWidth: 4, borderColor: cardColor(g.color), paddingLeft: s.md }]}
        >
          <View style={ui.fill}>
            <Label kind="heading">{g.title}</Label>
          </View>
          {g.daily && <DailyTag />}
          <Icon name="right" color={c.muted} n={18} />
        </Pressable>
        {proud && <ProudDay entry={proud} />}
        {latest?.photo?.uri && (
          <View style={ui.picture}>
            <Artwork picture={latest.photo} />
          </View>
        )}
        {latest && <Label>{latest.text}</Label>}
        {latest && <Reactions home={home} goal={g} entry={latest} week={week} />}
        <Slipped goal={g} home={home} nudge={nudge} />
      </View>
    );
  });
}
