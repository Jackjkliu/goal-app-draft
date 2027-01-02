import { useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { Platform, type TextInput, View } from 'react-native';
import Animated from 'react-native-reanimated';
import type { Backend, CheckInFields, GoalFields, Home, SharedGoal, Notice, SentNudge } from './backend';
import { Artwork, Icon } from './Artwork';
import { active, candidates, type Group } from './groupRules';
import { Coach, coaching } from './Coach';
import { Help } from './Help';
import { Ideas } from './Ideas';
import { PalPicker } from './PalPicker';
import { Entries, Sharing, groupOf, type Audience as Watchers } from './SharedGoal';
import type { Frame } from './crop';
import type { PhotoSource, Picture } from './data';
import { practicing } from './connect';
import { FirstGoal } from './FirstGoal';
import { Photo } from './Forms';
import { GroupChat } from './GroupChat';
import { PickDaily } from './GroupDailies';
import { GroupGoalPage } from './GroupGoals';
import { asSort, cleanTag, tagsOf, type Marks } from './order';
import { PinToggle, TagPicker } from './Tags';
import { didIt, mayChange, periodOf } from './groupGoalRules';
import { DailyPanel, DailyTag, PastDays } from './DailyGoal';
import { Reveal } from './Reveal';
import { otherAim, switchText } from './switchRules';
import { CardLook, CheckInDay, FinishBy, useBackground } from './GoalLook';
import { InviteLink } from './InviteLink';
import { inviteLink, inviteMessage } from './joinRules';
import { Tabs, type Tab } from './Network';
import { updateSeen, type Seen } from './news';
import { Social, Switcher } from './NetworkUI';
import { Nudge } from './Nudge';
import { NudgeHistory, NudgeWords } from './NudgeHistory';
import { toJpeg } from './photos';
import { Look, NoticeToggles, Toggle } from './Settings';
import { GroupForm, GroupGoal, GroupList, GroupPage, GroupSettings } from './SharedGroups';
import {
  Face,
  Notices,
  People,
  Profile,
  ProfileForm,
  ReportForm,
  type Prompt,
  type Shot as ProfileShot,
} from './SharedPeople';
import {
  Audience,
  FriendList,
  GoalsTab,
  MeTab,
  NetworkTab,
  Slipped,
  StreakRisk,
  TheirGoals,
  audience,
  viewers,
  colorOf,
  doneToday,
} from './SharedTabs';
import { cardColor, firstColor, space as s, usePalette, usePreferences, type GoalColor } from './theme';
import { useAction } from './useAction';
import { Button, Field, Label, Page, Pressable, ui, fadeIn } from './ui';
import { aimFor, checkInDue, checkInText, dayOf, finishText, mondayOf, streakRisk, targetFor } from './weeks';

const seenKey = 'goal-app.seen.v1';
const introKey = 'goal-app.intro.v1';
const promptKey = 'goal-app.prompts.v1';
const clearedKey = 'goal-app.cleared.v1';
const sortKey = 'goal-app.sort.v1';
const chatKey = 'goal-app.chat.v1';
const box = () => (practicing ? sessionStorage : localStorage);

type Screen =
  | 'list' | 'new' | 'edit' | 'detail' | 'check' | 'deleteGoal'
  | 'invite' | 'settings' | 'deleteAccount' | 'profile' | 'notices' | 'clearNotices'
  | 'nudge' | 'removePal' | 'group' | 'groupForm' | 'groupGoal' | 'groupSettings'
  | 'person' | 'friends' | 'picker' | 'block' | 'report' | 'privacy' | 'recovery' | 'coach' | 'chat' | 'nudges' | 'help'
  | 'groupGoalPage' | 'groupGoalForm' | 'groupDaily';

// Screens with unsaved words in them don't refresh underneath the person typing.
const forms: Screen[] = ['new', 'edit', 'check', 'profile', 'nudge', 'groupForm', 'picker', 'report', 'coach', 'groupGoalForm'];

// Goals stored on the server, for people who have signed in.
export function Together({
  backend,
  username,
  joined,
  landing,
  note,
  deleted,
  renamed,
}: {
  backend: Backend;
  username: string;
  joined?: string;
  // The group whose link was just used, to open first.
  landing?: string;
  // Something the joining screens still need to say.
  note?: string;
  deleted: () => void;
  renamed: (name: string) => void;
}) {
  const c = usePalette();
  const { run, busy, message, setMessage } = useAction();
  const [home, setHome] = useState<Home>();
  const [screen, show] = useState<Screen>(landing ? 'group' : 'list');
  const [tab, setTab] = useState<Tab>(landing ? 'Network' : 'Goals');
  const [asList, setAsList] = useState(false);
  const [sort, setSort] = useState(() => asSort(box().getItem(sortKey)));
  // The intro plays once on each device. Only people starting out get its question.
  const [intro, setIntro] = useState<'wait' | 'ask' | 'words' | 'none'>(() =>
    box().getItem(introKey) ? 'none' : 'wait',
  );
  const [firstTitle, setFirstTitle] = useState('');
  const [selected, select] = useState<string>();
  const [link, setLink] = useState<string>();
  const week = mondayOf(new Date());
  const goal = home?.goals.find((g) => g.id === selected);
  const [part, setPart] = useState(landing ? 'Groups' : 'Friends');
  const [groupId, setGroupId] = useState(landing);
  // The link made for a group, until its settings are opened again.
  // The open group goal. Missing while a new one is being made.
  const [togetherId, setTogetherId] = useState<string>();
  // The tapped notification, when nudges are opened from the bell.
  const [nudged, setNudged] = useState<Notice>();
  // The nudge being replied to.
  const [answering, setAnswering] = useState<SentNudge>();
  // The name of the goal a nudge is about, if it was opened from one.
  const [about, setAbout] = useState<string>();
  const [groupLink, setGroupLink] = useState<string>();
  // The newest message seen in each group's chat, on this device.
  const [chats, setChats] = useState<Record<string, number>>(() => JSON.parse(box().getItem(chatKey) ?? '{}'));
  const unread = (g: Group) => !!g.chat && g.chat > (chats[g.id] ?? 0);
  const group = home?.groups.find((g) => g.id === groupId);
  const [palId, setPalId] = useState<string>();
  const pal = home?.pals.find((p) => p.id === palId);
  const [sent, setSent] = useState<string>();
  const sentNote = sent && (
    <View accessibilityLiveRegion="polite">
      <Label color={c.success}>Your nudge is on its way to {sent}.</Label>
    </View>
  );
  // Shown once, right after it's made.
  const [code, setCode] = useState<string>();
  const [personId, setPersonId] = useState<string>();
  const person = home?.people[personId ?? ''];
  // The goal being talked through with the coach, if it exists yet.
  const [topic, setTopic] = useState<string>();
  // Whether the check-in form opens at next week's target.
  const [toNext, setToNext] = useState(false);
  // The group a new daily goal is being made for.
  const [dailyFor, setDailyFor] = useState<string>();
  const [groupTab, setGroupTab] = useState('Feed');
  const { settings } = usePreferences();
  // Where Back goes from pages that open from several places.
  const [origins, setOrigins] = useState<Partial<Record<Screen, Screen>>>({});

  const asked = useRef(0);
  const shown = useRef(0);
  async function refresh() {
    const turn = ++asked.current;
    const next = await backend.home();
    // A slow, older answer must not replace a newer one.
    if (turn < shown.current) return;
    shown.current = turn;
    setHome(next);
  }
  useEffect(() => {
    void run(refresh);
  }, []);
  // Pals change things from their own phones, so keep checking while this is open.
  // Quiet on failure: what's on screen is still useful, and the next check may work.
  useEffect(() => {
    if (forms.includes(screen)) return;
    const check = () => {
      if (shown.current && !document.hidden) refresh().catch(() => {});
    };
    check();
    const timer = setInterval(check, 10_000);
    window.addEventListener('focus', check);
    document.addEventListener('visibilitychange', check);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', check);
      document.removeEventListener('visibilitychange', check);
    };
  }, [screen]);

  const [seen, setSeen] = useState<Seen>(() => JSON.parse(box().getItem(seenKey) ?? '{}'));
  useEffect(() => {
    if (!home) return;
    const next = updateSeen(seen, home.goals, screen === 'detail' ? selected : undefined);
    const text = JSON.stringify(next);
    if (text === JSON.stringify(seen)) return;
    box().setItem(seenKey, text);
    setSeen(next);
  }, [home, screen, selected, seen]);

  useEffect(() => {
    if (!home || intro !== 'wait') return;
    setIntro(home.weeks.length || home.goals.some((g) => g.mine) ? 'words' : 'ask');
  }, [home, intro]);
  function introDone(title?: string) {
    box().setItem(introKey, '1');
    if (!title) return;
    void run(async () => {
      // If this can't be saved, the form opens with their words still in it.
      setFirstTitle(title);
      show('new');
      await backend.addGoal({ title, target: '', color: 'moss' });
      show(landing ? 'group' : 'list');
      setFirstTitle('');
      await refresh();
    });
  }

  function visit(next: Screen) {
    if (screen !== next) setOrigins({ ...origins, [next]: screen });
    go(next);
  }
  const leave = () => go(origins[screen] ?? 'list');
  function view(id: string) {
    if (id === home!.id) {
      setTab('Me');
      return go('list');
    }
    // Their nudges were opened from their profile, so this goes back to it.
    if (screen === 'nudges' && origins.nudges === 'person') return leave();
    setPersonId(id);
    visit('person');
  }
  function openNudges(id: string, tapped?: Notice) {
    setSent(undefined);
    setNudged(tapped);
    setPersonId(id);
    visit('nudges');
  }
  // A reply says what it answers. Anything else starts a nudge of its own.
  function openNudge(id: string, reply?: SentNudge, goal?: SharedGoal) {
    setSent(undefined);
    setAnswering(reply);
    setAbout(goal?.title);
    setPalId(id);
    visit('nudge');
  }
  function openGoal(id: string) {
    select(id);
    visit('detail');
  }
  function openGroup(id: string, part = 'Feed') {
    setSent(undefined);
    setGroupId(id);
    setGroupTab(part);
    visit('group');
  }

  const together = home?.groupGoals.find((g) => g.id === togetherId);
  const groupGoals = {
    open: (id: string) => {
      setTogetherId(id);
      visit('groupGoalPage');
    },
    // Tapping a finished one opens it, where it can be undone.
    check: (id: string) => {
      const goal = home!.groupGoals.find((g) => g.id === id)!;
      const day = periodOf(goal, dayOf(new Date()), week);
      if (didIt(goal, home!.id, day)) return groupGoals.open(id);
      void act(() => backend.markGroupGoal(id, day, true));
    },
  };
  function openChat(id: string) {
    setGroupId(id);
    visit('chat');
  }
  function sawChat(id: string, newest: number) {
    setChats((now) => {
      if (newest <= (now[id] ?? 0)) return now;
      const next = { ...now, [id]: newest };
      box().setItem(chatKey, JSON.stringify(next));
      return next;
    });
  }

  const [opened, setOpened] = useState<string[]>(() => JSON.parse(box().getItem(promptKey) ?? '[]'));
  // Reminders cleared from the list. Weekly ones come back with the next week.
  const [cleared, setCleared] = useState<string[]>(() => JSON.parse(box().getItem(clearedKey) ?? '[]'));
  function prompts(): Prompt[] {
    if (!home) return [];
    const mine = home.goals.filter((g) => g.mine && !g.daily);
    const list: Omit<Prompt, 'read'>[] = [];
    if (!home.recovery)
      list.push({
        id: 'recovery',
        text: 'Save your recovery code',
        detail: 'It gets you back in if you lose this phone',
        open: () => visit('recovery'),
      });
    if (settings.reminders)
      for (const g of mine) {
        const detail = checkInDue(g, week, dayOf(new Date()));
        if (detail)
          list.push({
            id: 'check/' + g.id + '/' + week,
            text: 'Time to check in on “' + g.title + '”',
            detail,
            open: () => openGoal(g.id),
          });
      }
    for (const g of home.groups)
      if (g.daily && !g.dailies.some((d) => d.person === home.id))
        list.push({
          id: 'daily/' + g.id,
          text: 'Pick a daily goal for ' + g.name,
          detail: 'Everyone in the group chooses their own',
          open: () => {
            setGroupId(g.id);
            visit('groupDaily');
          },
        });
    for (const g of home.groups)
      if (unread(g))
        list.push({
          id: 'chat/' + g.id + '/' + g.chat,
          text: 'New messages in ' + g.name,
          detail: 'Open the group chat',
          open: () => openChat(g.id),
        });
    if (settings.votes)
      for (const g of home.groups)
        if (
          active(g).length > 2 &&
          candidates(g, home.id, week).length &&
          !g.myVotes.some((v) => v.week === week)
        )
          list.push({
            id: 'vote/' + g.id + '/' + week,
            text: 'Voting is open in ' + g.name,
            detail: 'Pick the check-in that stood out',
            open: () => openGroup(g.id, 'Vote'),
          });
    return list.filter((p) => !cleared.includes(p.id)).map((p) => ({ ...p, read: opened.includes(p.id) }));
  }
  const reminders = prompts();
  const muted = new Set(home?.goals.filter((g) => g.muted).map((g) => g.id));
  const notices = (home?.notices ?? []).filter((n) => (settings.nudges || n.kind !== 'nudge') && !(n.goal && muted.has(n.goal)));
  // People in your groups who could become pals.
  const strangers = home
    ? [...new Set(home.groups.flatMap((g) => active(g).map((m) => m.id)))]
        .filter(
          (id) =>
            id !== home.id &&
            home.people[id] &&
            !home.asked.includes(id) &&
            ![...home.pals, ...home.requests, ...home.blocked].some((p) => p.id === id),
        )
        .map((id) => ({ id, name: home.people[id].name }))
    : [];

  // Quiet: if this fails, they simply stay marked as new.
  function readPrompts(ids: string[]) {
    box().setItem(promptKey, JSON.stringify(ids));
    setOpened(ids);
  }
  function readNotice(id?: Notice['id']) {
    if (home?.notices.some((n) => !n.read && (id === undefined || n.id === id)))
      void backend.readNotices(id).then(refresh).catch(() => {});
  }
  async function clearAll() {
    // Reads the list first, because saving can change it.
    const ids = [...cleared, ...reminders.map((p) => p.id)];
    if (notices.length) await backend.clearNotices(Math.max(...notices.map((n) => Number(n.id))), !settings.nudges);
    box().setItem(clearedKey, JSON.stringify(ids));
    setCleared(ids);
  }
  function go(next: Screen) {
    setMessage(undefined);
    show(next);
  }
  // Leave the form only once the server has the change.
  const save = (action: () => Promise<void>, next: Screen) =>
    run(async () => {
      await action();
      await refresh();
      show(next);
    });
  const act = (action: () => Promise<void>) =>
    run(async () => {
      await action();
      await refresh();
    });
  const tags = tagsOf([...(home?.goals ?? []), ...(home?.groupGoals ?? [])]);
  const organize = (id: string, marks: Marks) => {
    if (!busy) void act(() => backend.markGoal(id, marks));
  };
  // Changes the target wherever targetFor reads it from.
  function setTarget(goal: SharedGoal, target: string) {
    const { entry } = aimFor(goal, week);
    if (entry)
      return backend.checkIn(goal.id, {
        week: entry.week,
        text: entry.text,
        met: entry.met,
        next: target,
        photo: entry.photo?.path ?? null,
      });
    const { title, color, photo } = goal;
    return backend.editGoal(goal.id, { title, target, color, photo: photo?.path ?? null });
  }
  function talk(id?: string) {
    setTopic(id);
    visit('coach');
  }
  // Uploads newly picked photos, saves, then clears the files that were replaced.
  // If saving fails, the new files are cleared instead.
  async function withPhotos(
    shots: (Shot | undefined)[],
    before: (string | undefined)[],
    action: (paths: (string | null)[]) => Promise<void>,
  ) {
    const added: string[] = [];
    const paths: (string | null)[] = [];
    try {
      for (const shot of shots) {
        if (shot && !shot.path) {
          shot.path = await backend.addPhoto(await toJpeg(shot.uri, shot.crop, shot.frame));
          added.push(shot.path);
        }
        paths.push(shot?.path ?? null);
      }
      await action(paths);
    } catch (error) {
      for (const shot of shots) if (shot?.path && added.includes(shot.path)) delete shot.path;
      void backend.dropPhotos(added);
      throw error;
    }
    void backend.dropPhotos(before.filter((p): p is string => !!p && !paths.includes(p)));
  }
  const notice = message && (
    <View accessibilityRole="alert">
      <Label>{message}</Label>
    </View>
  );

  function page() {
    if (screen === 'new')
      return (
        <GoalForm
          home={home!}
          title={firstTitle}
          key={dailyFor ?? 'any'}
          daily={!!dailyFor}
          color={firstColor(username, home!.goals.filter((g) => g.mine).length)}
          busy={busy}
          notice={notice}
          back={() => {
            setFirstTitle('');
            setDailyFor(undefined);
            go(dailyFor ? 'groupDaily' : 'list');
          }}
          tags={tags}
          save={(fields) =>
            run(async () => {
              let id = '';
              await withPhotos([fields.shot], [], async ([photo]) => {
                id = await backend.addGoal({ title: fields.title, target: fields.target, color: fields.color, finishBy: fields.finishBy, daily: fields.daily, fade: fields.fade, checkInDay: fields.checkInDay, nudgeMe: fields.nudgeMe, photo });
              });
              setFirstTitle('');
              const tag = cleanTag(fields.tag, tags);
              // The goal exists from here on, so a failure mustn't lead to making it twice.
              const { pals, groups, all } = fields.watchers;
              const results = await Promise.allSettled([
                ...(tag ? [backend.markGoal(id, { tag })] : []),
                ...(all && !practicing ? [backend.shareWithAll(id, true, week)] : pals.map((p) => backend.share(id, p, week))),
                ...groups.map((g) => backend.setGroupGoal(g, id, week)),
                ...(dailyFor && fields.daily ? [backend.setGroupDaily(dailyFor, id, week)] : []),
              ]);
              setDailyFor(undefined);
              show(dailyFor ? 'group' : 'list');
              await refresh();
              if (results.some((result) => result.status === 'rejected'))
                setMessage('Your goal is saved, but its tag or sharing didn’t work. Open it to try again.');
            })
          }
        />
      );
    if (screen === 'edit' && goal)
      return (
        <GoalForm
          exists
          daily={goal.daily}
          title={goal.title}
          target={goal.target}
          color={colorOf(goal)}
          // After a check-in, the weekly target comes from its next step instead.
          started={!goal.daily && goal.checkIns.some((e) => e.week < week)}
          switching={{ ...switchText(goal, home!, week, dayOf(new Date())), aim: otherAim(goal, week) }}
          busy={busy}
          notice={notice}
          back={() => go('detail')}
          photo={goal.photo}
          fade={goal.fade}
          finishBy={goal.finishBy ?? undefined}
          checkInDay={goal.checkInDay ?? undefined}
          nudgeMe={!!goal.nudgeMe}
          tag={goal.tag}
          tags={tags}
          save={({ shot, watchers: _, daily, tag, target, ...fields }) =>
            save(
              () =>
                withPhotos([shot], [goal.photo?.path], async ([photo]) => {
                  // First, so a failure here leaves the photo out of it.
                  const clean = cleanTag(tag, tags);
                  if (clean !== (goal.tag ?? '')) await backend.markGoal(goal.id, { tag: clean });
                  const switched = !!daily !== !!goal.daily;
                  if (switched) await backend.switchGoal(goal.id, !!daily, target);
                  await backend.editGoal(goal.id, { ...fields, target: switched ? undefined : target, photo });
                }),
              'detail',
            )
          }
        />
      );
    if (screen === 'settings')
      return (
        <Page
          title="Settings"
          back={() => go('list')}
          action={<Button compact icon="help" label="How it works" onPress={() => go('help')} />}
        >
          <Look />
          {!practicing && (
            <View style={[ui.panel, { backgroundColor: c.surface }]}>
              <Label kind="heading">Notifications</Label>
              <Label kind="label" color={c.muted}>
                Choose what appears behind the bell on this device. Your phone won’t get alerts yet.
              </Label>
              <NoticeToggles />
            </View>
          )}
          <Button label="Privacy" icon="lock" onPress={() => go('privacy')} />
          <View style={[ui.panel, { backgroundColor: c.surface }]}>
            <Label kind="heading">Account</Label>
            <Label>You’re {username}</Label>
            <Label color={c.muted}>
              {practicing
                ? 'Practice mode, saved only in this browser tab.'
                : home?.recovery
                  ? 'You’ve made a recovery code. It opens your account on any phone.'
                  : 'Your account is only in this browser. Without a recovery code, clearing its website data or losing this phone means losing your account.'}
            </Label>
            {!practicing && (
              <Button label="Recovery code" icon="lock" primary={!home?.recovery} onPress={() => visit('recovery')} />
            )}
            <Button label="Delete account" onPress={() => go('deleteAccount')} />
          </View>
        </Page>
      );
    if (screen === 'help') return <Help back={() => go('settings')} />;
    if (screen === 'coach') {
      const about = home!.goals.find((g) => g.mine && g.id === topic);
      return (
        <Coach
          title={about?.title}
          aim={about ? aimFor(about, week).label : ''}
          busy={busy}
          back={leave}
          send={(turns) => backend.coach(about?.id ?? null, turns)}
          save={(text) => {
            if (about) return void save(() => setTarget(about, text), 'detail');
            setFirstTitle(text);
            go('new');
          }}
        />
      );
    }
    if (screen === 'recovery')
      return (
        <Page
          title="Recovery code"
          back={() => {
            setCode(undefined);
            leave();
          }}
        >
          {code ? (
            <>
              <Label kind="title">Save this now</Label>
              <Label>
                You won’t be able to see it again. Keep it somewhere you can reach without this phone, such as a
                password manager or a note that syncs.
              </Label>
              <InviteLink link={code} label="Copy code" />
              <Label color={c.muted}>
                To use it, open the app on another phone and tap “I have a recovery code”. Keep it private, because
                anyone who has it can open your account.
              </Label>
            </>
          ) : (
            <>
              <Label kind="title">Get back in from any phone</Label>
              <Label>
                If you switch phones or clear your browser, this code opens your account again, with your goals, pals
                and streaks.
              </Label>
              {home!.recovery && (
                <Label>You already made a code. Making a new one stops the old one from working.</Label>
              )}
              {notice}
              <Button
                primary
                label={home!.recovery ? 'Make a new code' : 'Make my code'}
                disabled={busy}
                onPress={() =>
                  run(async () => {
                    setCode(await backend.recoveryCode());
                    await refresh();
                  })
                }
              />
            </>
          )}
        </Page>
      );
    if (screen === 'privacy')
      return (
        <Page title="Privacy" back={() => go('settings')}>
          <View style={[ui.panel, { backgroundColor: c.surface }]}>
            <Label kind="heading">Who sees what</Label>
            <Label color={c.muted}>
              Pals and people in your groups see your name, picture and background. They see a goal only if you
              share it, from that week on.
            </Label>
            <Label color={c.muted}>
              Everything is stored online so it can reach your friends. The person who runs this app can access
              it. Location details are removed from photos before they’re sent.
            </Label>
            {coaching && (
              <Label color={c.muted}>
                If you use the goal coach, your messages and the goal you’re discussing are sent to Anthropic, the
                company behind the AI, which may keep them for 30 days. This app doesn’t save those chats.
              </Label>
            )}
          </View>
          <View style={ui.tight}>
            <Label kind="heading">Goal visibility</Label>
            <Label color={c.muted}>
              New goals start private. Open one to change who can see it. Taking it out of a group keeps the points
              you’ve earned.
            </Label>
          </View>
          {home!.goals
            .filter((g) => g.mine)
            .map((g) => (
              <Pressable
                key={g.id}
                accessibilityRole="button"
                accessibilityLabel={'Visibility for ' + g.title}
                onPress={() => openGoal(g.id)}
                style={[ui.panel, { backgroundColor: c.surface }]}
              >
                <Label kind="heading">{g.title}</Label>
                <View style={ui.row}>
                  <View style={ui.fill}>
                    <Audience goal={g} home={home!} />
                  </View>
                  <Icon name="right" color={c.muted} n={18} />
                </View>
              </Pressable>
            ))}
          {home!.blocked.length > 0 && (
            <View style={ui.block}>
              <Label kind="heading">Blocked people</Label>
              {notice}
              {home!.blocked.map(({ id, name }) => (
                <View key={id} style={ui.row}>
                  <View style={ui.fill}>
                    <Label>{name}</Label>
                  </View>
                  <Button label={'Unblock ' + name} disabled={busy} onPress={() => act(() => backend.unblock(id))} />
                </View>
              ))}
            </View>
          )}
        </Page>
      );
    if (screen === 'friends')
      return (
        <Page title="Pals" back={() => go('list')}>
          <FriendList home={home!} />
        </Page>
      );
    if (screen === 'person' && person && personId)
      return (
        <Profile
          key={personId}
          home={home!}
          id={personId}
          busy={busy}
          notice={notice}
          back={leave}
          goals={<TheirGoals home={home!} id={personId} week={week} open={openGoal} nudge={(g) => openNudge(g.ownerId, undefined, g)} />}
          ask={() => act(() => backend.askPal(personId))}
          answer={(yes) => act(() => backend.answerPal(personId, yes))}
          nudge={() => openNudge(personId)}
          // Going back, if that's where this profile was opened from.
          history={() => (origins.person === 'nudges' ? leave() : openNudges(personId))}
          remove={() => {
            setPalId(personId);
            visit('removePal');
          }}
          block={() => go('block')}
          report={() => go('report')}
        />
      );
    if (screen === 'block' && person && personId)
      return (
        <Page title="Block" back={() => go('person')}>
          <Label kind="title">Block {person.name}?</Label>
          <Label>
            You’ll stop being pals, and {person.name} can’t nudge you, send requests or use your invite links.
            They won’t be told.
          </Label>
          <Label color={c.muted}>
            If you’re in a group together, you’ll still see each other there. Leave the group to stop that.
          </Label>
          {notice}
          <Button primary label="Cancel" disabled={busy} onPress={() => go('person')} />
          <Button
            label={'Block ' + person.name}
            disabled={busy}
            onPress={() =>
              save(async () => {
                await backend.block(personId);
                setTab('Network');
                setPart('Friends');
              }, 'list')
            }
          />
        </Page>
      );
    if (screen === 'report' && person && personId)
      return (
        <ReportForm
          name={person.name}
          busy={busy}
          notice={notice}
          back={() => go('person')}
          send={(reason) =>
            run(async () => {
              await backend.report(personId, reason);
              show('person');
              setMessage('Thanks. Your report was sent.');
            })
          }
        />
      );
    if (screen === 'picker' && strangers.length)
      return (
        <PalPicker
          choices={strangers}
          face={({ id }, n) => <Face person={home!.people[id]} n={n} />}
          back={() => go('list')}
          hint="These are people from your groups. Once they accept, you can nudge each other and share goals."
          done="Request sent"
          notice={notice}
          add={(id) =>
            void run(async () => {
              show('list');
              await backend.askPal(id);
              await refresh();
              setMessage('Your request is on its way to ' + home!.people[id].name + '.');
            })
          }
        />
      );
    if (screen === 'invite')
      return (
        <Page title="Invite friends" back={() => go('list')}>
          {link && (
            <>
              <Label color={c.muted}>
                Send this to a friend or a whole group chat. Everyone who joins with it becomes your pal. It
                works for up to 50 people and expires in 7 days.
              </Label>
              <InviteLink link={link} message={inviteMessage(username, link)} />
              {notice}
              <View style={ui.tight}>
                <Label color={c.muted}>
                  Sent it to the wrong place? You can turn off every link you’ve sent. Pals who already joined
                  stay.
                </Label>
                <Button
                  label="Turn off my links"
                  disabled={busy}
                  onPress={() =>
                    run(async () => {
                      await backend.endInvites();
                      setLink(undefined);
                    })
                  }
                />
              </View>
            </>
          )}
          {!link && <Label>Your links are off. Go back and tap Invite friends to make a new one.</Label>}
          {practicing && link && (
            <Label kind="label" color={c.muted}>
              Practice mode. This link won’t work for anyone yet.
            </Label>
          )}
        </Page>
      );
    if (screen === 'check' && goal)
      return (
        <CheckInForm
          toNext={toNext}
          goal={goal}
          week={week}
          busy={busy}
          notice={notice}
          back={() => go('detail')}
          audience={audience(goal, home!)}
          save={({ shot, target, ...entry }) =>
            save(
              async () => {
                if (target)
                  await backend.editGoal(goal.id, {
                    title: goal.title,
                    target,
                    color: goal.color,
                    photo: goal.photo?.path ?? null,
                  });
                await withPhotos(
                  [shot],
                  [goal.checkIns.find((e) => e.week === entry.week)?.photo?.path],
                  ([photo]) => backend.checkIn(goal.id, { ...entry, photo }),
                );
              },
              'detail',
            )
          }
        />
      );
    if (screen === 'deleteGoal' && goal) {
      // A goal that was switched has both.
      const kept = ([[goal.checkIns.length, 'check-in'], [goal.days?.length ?? 0, 'day']] as const)
        .filter(([n]) => n)
        .map(([n, kind]) => (n === 1 ? 'its ' + kind : `all ${n} of its ${kind}s`));
      const names = audience(goal, home!);
      const inGroups = home!.groups
        .filter((g) => g.members.some((m) => m.id === home!.id && !m.left && m.goal === goal.id) || g.dailies.some((d) => d.goal === goal.id))
        .map((g) => g.name);
      const risk = !goal.daily && home!.goals.filter((g) => g.mine && !g.daily).length === 1 && streakRisk(home!.weeks, week);
      return (
        <Page title="Delete goal" back={() => go('detail')}>
          <Label kind="title">Are you sure?</Label>
          <Label>
            “{goal.title}”
            {kept.length > 1 ? `, ${kept.join(' and ')}` : kept.length ? ' and ' + kept[0] : ''} will be
            deleted for good. You can’t undo this.
          </Label>
          {names.length > 0 && <Label>It will also disappear for {names.join(', ')}.</Label>}
          {inGroups.length > 0 && (
            <Label>
              You’ll need to pick another goal in {inGroups.join(', ')}.{goal.daily ? '' : ' Points you’ve earned there stay.'}
            </Label>
          )}
          {risk && <StreakRisk text={'This is your only weekly goal. Without it, y' + risk.slice(1)} />}
          {notice}
          <Button primary label="Keep goal" disabled={busy} onPress={() => go('detail')} />
          <Button
            label="Delete goal"
            disabled={busy}
            onPress={() =>
              save(async () => {
                await backend.deleteGoal(goal.id);
                void backend.dropPhotos(
                  [goal.photo, ...goal.checkIns.map((e) => e.photo)].flatMap((p) => (p ? [p.path] : [])),
                );
              }, 'list')
            }
          />
        </Page>
      );
    }
    if (screen === 'deleteAccount')
      return (
        <Page title="Delete account" back={() => go('settings')}>
          <Label kind="title">Are you sure?</Label>
          <Label>
            Your name, goals, check-ins, streak and pals will be deleted for good. Goals you share will
            disappear for your pals too.
          </Label>
          <Label>You can’t undo this. To come back, you’d need an invite and would start from scratch.</Label>
          {notice}
          <Button primary label="Keep my account" disabled={busy} onPress={() => go('settings')} />
          <Button
            label="Delete my account"
            disabled={busy}
            onPress={() =>
              run(async () => {
                await backend.deleteAccount();
                box().removeItem(seenKey);
                box().removeItem(sortKey);
                box().removeItem(introKey);
                deleted();
              })
            }
          />
        </Page>
      );
    if (screen === 'detail' && goal)
      return (
        <Page
          title="Goal"
          back={leave}
          action={goal.mine && <Button compact icon="edit" label="Edit goal" onPress={() => go('edit')} />}
        >
          {goal.photo?.uri && (
            <View style={ui.picture}>
              <Artwork picture={goal.photo} />
            </View>
          )}
          <View style={ui.tight}>
            <View style={[ui.row, { borderLeftWidth: 4, borderLeftColor: cardColor(goal.color), paddingLeft: s.md }]}>
              <View style={ui.fill}>
                <Label kind="title">{goal.title}</Label>
              </View>
              {goal.daily && <DailyTag />}
            </View>
            <Audience goal={goal} home={home!} />
            {goal.finishBy && (
              <Label kind="label" color={c.muted}>
                {finishText(goal.finishBy, dayOf(new Date()))}
              </Label>
            )}
            {goal.mine && checkInText(goal, week, dayOf(new Date())) && (
              <Label kind="label" color={c.muted}>
                {checkInText(goal, week, dayOf(new Date()))}
              </Label>
            )}
            {!!goal.tag && (
              <Label kind="label" color={c.muted}>
                Tag: {goal.tag}
              </Label>
            )}
          </View>
          {goal.daily && (
            <DailyPanel
              key={'days ' + goal.id}
              goal={goal}
              busy={busy}
              // Groups only see which days were done, so notes go to pals.
              sharedWith={viewers(goal, home!).pals}
              tick={(day, yes) => act(() => backend.tickDay(goal.id, day, yes))}
              share={(day, text) => act(() => backend.shareDay(goal.id, day, text))}
            />
          )}
          {!goal.daily && <View style={[ui.panel, { backgroundColor: c.surface }]}>
            <Label color={c.muted}>This week’s target</Label>
            {targetFor(goal, week) ? (
              <Label kind="heading">{targetFor(goal, week)}</Label>
            ) : goal.mine ? (
              <Button label="Set weekly target" onPress={() => go('edit')} />
            ) : (
              <Label>Not set yet</Label>
            )}
            <Slipped goal={goal} home={home!} nudge={(g) => openNudge(g.ownerId, undefined, g)} />
            {goal.mine && (
              <Button
                primary
                label={goal.checkIns.some((e) => e.week === week) ? 'Edit check-in' : 'Check in'}
                onPress={() => {
                  setToNext(false);
                  go('check');
                }}
              />
            )}
            {coaching && !practicing && goal.mine && !audience(goal, home!).length && (
              <Button label="Help me find a small step" onPress={() => talk(goal.id)} />
            )}
          </View>}
          {notice}
          {!goal.mine && !practicing && (
            <View style={ui.tight}>
              <Toggle
                title="Mute this goal"
                checked={!!goal.muted}
                toggle={() => !busy && act(() => backend.muteGoal(goal.id, !goal.muted))}
              />
              <Label kind="label" color={c.muted}>
                {goal.muted
                  ? `You won’t get updates about it, and it stays at the bottom of Goals. ${goal.owner} isn’t told.`
                  : `Turn this on to stop getting updates about it. ${goal.owner} won’t be told.`}
              </Label>
            </View>
          )}
          {goal.mine && <PinToggle pinned={goal.pinned} busy={busy} mark={(marks) => organize(goal.id, marks)} />}
          {goal.mine && (
            <View style={ui.block}>
              <Label kind="heading">Share with a pal</Label>
              <Label color={c.muted}>
                {home!.pals.length
                  ? goal.daily
                    ? 'They’ll see this goal and only the days you choose to share.'
                    : 'They’ll see this goal, its target and your check-ins from this week onward. Earlier weeks stay private.'
                  : 'Invite friends first. Once someone joins, you can share this goal with them.'}
              </Label>
              {!practicing && (
                <View style={ui.tight}>
                  <Toggle
                    title="Share with all pals"
                    checked={!!goal.allPals}
                    toggle={() => !busy && act(() => backend.shareWithAll(goal.id, !goal.allPals, week))}
                  />
                  <Label kind="label" color={c.muted}>
                    {goal.allPals
                      ? 'Pals you add later will see it too.'
                      : 'Turn this on to share with every pal, including ones you add later.'}
                  </Label>
                </View>
              )}
              {home!.pals.map((pal) => {
                const shared = goal.sharedWith.includes(pal.id);
                return (
                  <Button
                    key={pal.id}
                    disabled={busy}
                    icon={shared ? 'check' : undefined}
                    label={shared ? 'Stop sharing with ' + pal.name : 'Share with ' + pal.name}
                    onPress={() =>
                      save(
                        async () => {
                          if (!shared) return backend.share(goal.id, pal.id, week);
                          // Leaving someone out means it's no longer for everyone.
                          if (goal.allPals) await backend.shareWithAll(goal.id, false, week);
                          await backend.unshare(goal.id, pal.id);
                        },
                        'detail',
                      )
                    }
                  />
                );
              })}
            </View>
          )}
          {goal.mine && goal.daily && home!.groups.some((g) => g.daily) && (
            <View style={ui.block}>
              <Label kind="heading">Do it with a group</Label>
              <Label color={c.muted}>The group sees its name and which days you did it, from this week on. It doesn’t see your notes.</Label>
              {home!.groups.filter((g) => g.daily).map((g) => {
                const current = g.dailies.find((d) => d.person === home!.id)?.goal;
                const here = current === goal.id;
                return (
                  <Button
                    key={g.id}
                    disabled={busy}
                    icon={here ? 'check' : undefined}
                    label={here ? 'Take out of ' + g.name : current ? 'Switch ' + g.name + ' to this goal' : 'Use in ' + g.name}
                    onPress={() => act(() => backend.setGroupDaily(g.id, here ? null : goal.id, week))}
                  />
                );
              })}
            </View>
          )}
          {goal.mine && !goal.daily && home!.groups.length > 0 && (
            <View style={ui.block}>
              <Label kind="heading">Use in a group</Label>
              <Label color={c.muted}>You compete with one goal in each group.</Label>
              {home!.groups.map((g) => {
                const current = g.members.find((m) => m.id === home!.id)?.goal;
                const here = current === goal.id;
                return (
                  <Button
                    key={g.id}
                    disabled={busy}
                    icon={here ? 'check' : undefined}
                    label={here ? 'Take out of ' + g.name : current ? 'Switch ' + g.name + ' to this goal' : 'Use in ' + g.name}
                    onPress={() => act(() => backend.setGroupGoal(g.id, here ? null : goal.id, week))}
                  />
                );
              })}
            </View>
          )}
          {!goal.daily && (!goal.mine || audience(goal, home!).length > 0) && (
            <Ideas
              key={'ideas ' + goal.id}
              home={home!}
              goal={goal}
              busy={busy}
              aim={aimFor(goal, week).label}
              ask={(open) => act(() => backend.askForIdeas(goal.id, open))}
              like={(idea, yes) => act(() => backend.likeIdea(idea, yes))}
              suggest={async (text) => {
                let sent = false;
                await run(async () => {
                  sent = await backend.suggestIdea(goal.id, text);
                  if (!sent) return setMessage('You can have three ideas on a goal at a time. Remove one to add another.');
                  await refresh();
                });
                return sent;
              }}
              back={(idea, yes) => act(() => backend.backIdea(idea, yes))}
              use={(text) => act(() => setTarget(goal, text))}
              remove={(idea) => act(() => backend.removeIdea(idea))}
            />
          )}
          {(!goal.daily || goal.checkIns.length > 0) && <Entries key={goal.id + !!goal.daily} earlier={goal.daily} home={home!} goal={goal} week={week} check={() => {
            setToNext(true);
            go('check');
          }} />}
          <PastDays goal={goal} />
          {goal.mine && <Button label="Delete goal" disabled={busy} onPress={() => go('deleteGoal')} />}
        </Page>
      );

    if (screen === 'profile')
      return (
        <ProfileForm
          home={home!}
          busy={busy}
          notice={notice}
          back={() => go('list')}
          save={({ name, avatar, cover }) => {
            const me = home!.people[home!.id] as { avatar?: Shot; cover?: Shot };
            const { edits } = home!;
            // The full photo is saved next to its crop, for adjusting later.
            const full = (shot?: Shot): Shot | undefined =>
              shot?.crop && { uri: shot.uri, path: shot.original };
            return save(async () => {
              await withPhotos(
                [avatar, cover && { ...cover, frame: 'banner' as const }, full(avatar), full(cover)],
                [me.avatar?.path, me.cover?.path, edits.avatar?.path, edits.cover?.path],
                ([a, b, fullA, fullB]) =>
                  backend.editProfile({
                    username: name,
                    avatar: a,
                    cover: b,
                    edits: {
                      avatar: avatar?.crop && fullA ? { path: fullA, crop: avatar.crop } : undefined,
                      cover: cover?.crop && fullB ? { path: fullB, crop: cover.crop } : undefined,
                    },
                  }),
              );
              renamed(name);
            }, 'list');
          }}
        />
      );
    if (screen === 'notices')
      return (
        <Notices
          home={home!}
          notices={notices}
          prompts={reminders.map((p) => ({
            ...p,
            open: () => {
              readPrompts([...opened, p.id]);
              p.open();
            },
          }))}
          back={() => go('list')}
          readAll={() => {
            readPrompts(reminders.map((p) => p.id));
            readNotice();
          }}
          clear={() => go('clearNotices')}
          open={(n) => {
            readNotice(n.id);
            if (n.kind === 'nudge') return openNudges(n.actor, n);
            if (n.goal) return openGoal(n.goal);
            if (home!.groups.some((g) => g.id === n.group)) return openGroup(n.group!);
            // An invite or a request is answered in Network.
            setTab('Network');
            setPart(n.group ? 'Groups' : 'Friends');
            go('list');
          }}
        />
      );
    if (screen === 'clearNotices')
      return (
        <Page title="Clear notifications" back={() => go('notices')}>
          <Label kind="title">Are you sure?</Label>
          <Label>This removes every notification from your list. You can’t undo this.</Label>
          <Label color={c.muted}>
            Goals and check-ins stay. Pal requests and group invites you haven’t answered will still be in Network.
          </Label>
          {notice}
          <Button primary label="Keep them" disabled={busy} onPress={() => go('notices')} />
          <Button label="Clear all" disabled={busy} onPress={() => save(clearAll, 'notices')} />
        </Page>
      );
    if (screen === 'nudges' && person && personId)
      return (
        <NudgeHistory
          key={personId}
          home={home!}
          pal={personId}
          // The refreshed copy has a photo link that still works.
          opened={nudged && (home!.notices.find((n) => n.id === nudged.id) ?? nudged)}
          backend={backend}
          notice={sentNote}
          back={() => {
            setSent(undefined);
            leave();
          }}
          nudge={
            home!.pals.some((p) => p.id === personId)
              ? (reply) => openNudge(personId, reply)
              : undefined
          }
        />
      );
    if (screen === 'nudge' && pal)
      return (
        <Nudge
          key={pal.id}
          face={<Face person={home!.people[pal.id] ?? pal} n={48} />}
          name={pal.name}
          opener={origins.nudge === 'group' && group ? `Pick a daily goal to do with us in ${group.name}!` : about ? `How’s “${about.length > 80 ? about.slice(0, 80).trim() + '…' : about}” going?` : undefined}
          back={leave}
          answering={
            answering && (
              <View style={ui.tight}>
                <Label kind="label" color={c.muted}>Replying to</Label>
                <NudgeWords nudge={answering} name={answering.sender === pal.id ? pal.name : 'You'} />
              </View>
            )
          }
          limit={() => backend.nudgesLeft(pal.id)}
          footnote={pal.name + ' will find it behind the bell in the app.'}
          notice={notice}
          send={async ({ message: text, quote, image }) => {
            let worked = false;
            let full = false;
            await run(async () => {
              const shot = image && 'uri' in image ? { uri: image.uri } : undefined;
              await withPhotos([shot], [], async ([photo]) => {
                full = !(await backend.nudge(pal.id, { message: text, quote, photo, ...(answering && { answering: answering.id }) }));
                if (full) throw new Error('Limit');
              });
              worked = true;
              setSent(pal.name);
              // The new one belongs on top, not the one that was tapped.
              setNudged(undefined);
              show(origins.nudge === 'nudges' || origins.nudge === 'group' ? origins.nudge : 'list');
            });
            if (full) setMessage('You’ve sent ' + pal.name + ' 5 nudges in the last day. Try again later.');
            return worked;
          }}
        />
      );
    if (screen === 'removePal' && pal)
      return (
        <Page title="Remove pal" back={leave}>
          <Label kind="title">Are you sure?</Label>
          <Label>
            You and {pal.name} will stop seeing each other’s shared goals, and your nudges to each other will
            be deleted.
          </Label>
          <Label color={c.muted}>
            You’ll still see each other in groups you’re both in. To be pals again, one of you sends a new link.
          </Label>
          {notice}
          <Button primary label={'Keep ' + pal.name} disabled={busy} onPress={leave} />
          <Button
            label={'Remove ' + pal.name}
            disabled={busy}
            onPress={() => save(() => backend.removePal(pal.id), 'list')}
          />
        </Page>
      );
    if (screen === 'groupForm')
      return (
        <GroupForm
          group={group}
          busy={busy}
          notice={notice}
          back={() => go(group ? 'groupSettings' : 'list')}
          color={firstColor(username, home!.groups.length + 1)}
          save={({ membersEdit, ...fields }, picture) =>
            save(
              () =>
                withPhotos([picture && { ...picture, frame: 'group' }], [group?.photo?.path], async ([photo]) => {
                  if (group) await backend.editGroup(group.id, { ...fields, photo });
                  else {
                    setGroupLink(undefined);
                    setGroupId(await backend.createGroup({ ...fields, membersEdit, photo }, week));
                    setGroupTab('Feed');
                    setOrigins({ ...origins, group: 'list' });
                  }
                }),
              group ? 'group' : 'groupSettings',
            )
          }
        />
      );
    if (screen === 'groupGoal' && group)
      return (
        <GroupGoal
          home={home!}
          group={group}
          busy={busy}
          notice={notice}
          back={() => go('group')}
          add={() => go('new')}
          pick={(id) => save(() => backend.setGroupGoal(group.id, id, week), 'group')}
        />
      );
    if (screen === 'groupDaily' && group?.daily)
      return (
        <PickDaily
          home={home!}
          group={group}
          busy={busy}
          notice={notice}
          back={() => go('group')}
          add={() => {
            setDailyFor(group.id);
            go('new');
          }}
          pick={(id) => save(() => backend.setGroupDaily(group.id, id, week), 'group')}
        />
      );
    if (screen === 'groupSettings' && group)
      return (
        <GroupSettings
          home={home!}
          group={group}
          busy={busy}
          notice={notice}
          back={() => go('group')}
          invite={(id) => act(() => backend.inviteToGroup(group.id, id))}
          link={groupLink}
          makeLink={() =>
            run(async () => {
              setGroupLink(inviteLink(location.origin + location.pathname, await backend.createGroupLink(group.id)));
            })
          }
          endLinks={() =>
            run(async () => {
              await backend.endInvites(group.id);
              setGroupLink(undefined);
              setMessage('Your links to this group are off. People who already joined stay.');
            })
          }
          letDaily={(yes) => act(() => backend.letGroupDaily(group.id, yes))}
          letEdit={(yes) => act(() => backend.letMembersEdit(group.id, yes))}
          edit={() => go('groupForm')}
          leave={() => save(() => backend.leaveGroup(group.id), 'list')}
        />
      );
    if (screen === 'groupGoalPage' && together)
      return (
        <GroupGoalPage
          key={together.id}
          home={home!}
          goal={together}
          busy={busy}
          notice={notice}
          back={leave}
          mark={(day, yes) => act(() => backend.markGroupGoal(together.id, day, yes))}
          tags={tags}
          organize={(marks) => organize(together.id, marks)}
          edit={() => go('groupGoalForm')}
          remove={() =>
            save(async () => {
              await backend.deleteGroupGoal(together.id);
              if (together.photo) void backend.dropPhotos([together.photo.path]);
            }, origins.groupGoalPage ?? 'list')
          }
        />
      );
    if (screen === 'groupGoalForm' && (together ? mayChange(together, home!.id) : group))
      return (
        <GoalForm
          group={home!.groups.find((g) => g.id === (together?.group ?? group!.id))?.name}
          exists={!!together}
          daily={together?.daily ?? true}
          title={together?.title ?? ''}
          target={together?.target}
          color={together ? colorOf(together) : firstColor(username, home!.groupGoals.length + 2)}
          photo={together?.photo}
          fade={together?.fade}
          finishBy={together?.finishBy ?? undefined}
          busy={busy}
          notice={notice}
          back={() => go(together ? 'groupGoalPage' : 'group')}
          // Only a goal of your own has a check-in day, and each person tags this one on its page.
          save={({ shot, watchers: _, daily, checkInDay: __, nudgeMe: ___, tag: ____, ...fields }) =>
            save(
              () =>
                withPhotos([shot], [together?.photo?.path], async ([photo]) => {
                  const all = { ...fields, fade: !!fields.fade, finishBy: fields.finishBy ?? null, photo };
                  if (together) await backend.editGroupGoal(together.id, all);
                  else await backend.addGroupGoal(group!.id, !!daily, all);
                }),
              together ? 'groupGoalPage' : 'group',
            )
          }
        />
      );
    if (screen === 'chat' && group)
      return (
        <GroupChat
          key={group.id}
          home={home!}
          group={group}
          backend={backend}
          back={leave}
          seen={(newest) => sawChat(group.id, newest)}
        />
      );
    if (screen === 'group' && group)
      return (
        <GroupPage
          key={group.id}
          home={home!}
          week={week}
          group={group}
          tab={groupTab}
          select={setGroupTab}
          busy={busy}
          notice={notice}
          back={() => {
            setSent(undefined);
            leave();
          }}
          choose={() => go('groupGoal')}
          check={(id) => {
            select(id);
            setToNext(false);
            // The goal then goes back to this group.
            setOrigins({ ...origins, detail: 'group' });
            go('check');
          }}
          settings={() => {
            setGroupLink(undefined);
            go('groupSettings');
          }}
          goals={{
            ...groupGoals,
            add: () => {
              setTogetherId(undefined);
              go('groupGoalForm');
            },
          }}
          daily={{
            choose: () => go('groupDaily'),
            tick: (id) => void act(() => backend.tickDay(id, dayOf(new Date()), true)),
            nudge: openNudge,
            note: sentNote,
          }}
          chat={() => openChat(group.id)}
          unread={unread(group)}
          react={(owner, at, kind) => act(() => backend.react(group.id, owner, at, kind))}
          vote={(person) => act(() => backend.vote(group.id, person, week))}
        />
      );
    if (!home)
      return (
        <View style={[ui.content, { paddingTop: s.xl }]}>
          {notice}
          {message && <Button label="Try again" onPress={() => run(refresh)} />}
        </View>
      );
    // These return to the goal itself, which then goes back to the tabs.
    const begin = (id: string, next: Screen) => {
      select(id);
      setOrigins({ ...origins, detail: 'list' });
      setToNext(false);
      go(next);
    };
    const props = {
      home,
      week,
      username,
      open: openGoal,
      check: (id: string) => {
        const daily = home.goals.find((g) => g.id === id && g.daily);
        if (!daily) return begin(id, 'check');
        if (doneToday(daily)) return begin(id, 'detail');
        void act(() => backend.tickDay(id, dayOf(new Date()), true));
      },
      add: () => go('new'),
      settings: () => go('settings'),
    };
    return (
      <>
        {tab === 'Goals' && (
          <GoalsTab
            {...props}
            seen={seen}
            nudge={(g) => openNudge(g.ownerId, undefined, g)}
            me={() => setTab('Me')}
            top={
              <>
                {home.pals.some((pal) => pal.name === joined) && (
                  <Label color={c.success}>You and {joined} are pals</Label>
                )}
                {note && (
                  <View accessibilityRole="alert">
                    <Label>{note}</Label>
                  </View>
                )}
                {notice}
                {sentNote}
              </>
            }
          />
        )}
        {tab === 'Me' && (
          <MeTab
            {...props}
            together={groupGoals}
            list={asList}
            sort={sort}
            setSort={(next) => {
              setSort(next);
              box().setItem(sortKey, next);
            }}
            organize={organize}
            change={() => setAsList(!asList)}
            edit={(id) => begin(id, 'edit')}
            network={() => go('friends')}
            profile={() => go('profile')}
            coach={coaching && !practicing ? () => talk() : undefined}
          />
        )}
        {tab === 'Network' && (
          <NetworkTab
            {...props}
            busy={busy}
            part={part}
            setPart={setPart}
            nudge={openNudge}
            answer={(id, yes) => act(() => backend.answerPal(id, yes))}
            choose={strangers.length ? () => go('picker') : undefined}
            groups={
              practicing ? (
                <Label color={c.muted}>Groups need other people, so they’re not part of practice mode.</Label>
              ) : (
                <GroupList
                  home={home}
                  week={week}
                  busy={busy}
                  open={(id) => openGroup(id)}
                  create={() => {
                    setGroupId(undefined);
                    go('groupForm');
                  }}
                  unread={unread}
                  answer={(id, yes) => act(() => backend.answerGroup(id, yes, week))}
                />
              )
            }
            notice={
              <>
                {notice}
                {sentNote}
              </>
            }
            invite={() =>
              run(async () => {
                setLink(inviteLink(location.origin + location.pathname, await backend.createInvite()));
                show('invite');
              })
            }
          />
        )}
        <Tabs
          tab={tab}
          change={(next) => {
            setMessage(undefined);
            setSent(undefined);
            setTab(next);
          }}
        />
      </>
    );
  }
  if (intro === 'wait' && !message) return null;
  const content = () => (
    <Social.Provider
      value={{
        notifications: () => go('notices'),
        unread: [...notices, ...reminders].some((n) => !n.read),
        profile: () => {},
        reactions: {},
        react: () => {},
      }}
    >
      <People.Provider
        value={{
          view,
          react: (target, at, kind) => {
            const via = groupOf(target, home!);
            void act(() =>
              via
                ? backend.react(via.id, target.ownerId, at, kind)
                : backend.reactToPal(target.id, at, kind),
            );
          },
        }}
      >
        {/* A new key for each screen fades it in. Refreshing the data keeps the key. */}
        <Animated.View
          key={screen}
          entering={fadeIn()}
          style={{ flex: 1, width: '100%', maxWidth: 600, alignSelf: 'center' }}
        >
          {page()}
        </Animated.View>
      </People.Provider>
    </Social.Provider>
  );
  if (intro === 'none' || intro === 'wait') return content();
  return (
    <FirstGoal ask={intro === 'ask'} done={introDone}>
      {content}
    </FirstGoal>
  );
}

type Shot = ProfileShot & { frame?: Frame };
const shotOf = (image?: Picture): Shot | undefined => (image && 'uri' in image ? { ...image } : undefined);

type FormProps = { busy: boolean; notice: ReactNode; back: () => void };

function GoalForm({
  home,
  exists,
  started,
  busy,
  notice,
  back,
  save,
  group,
  tags = [],
  switching,
  ...initial
}: FormProps & {
  // For a goal that exists: what switching it between weekly and daily means.
  switching?: ReturnType<typeof switchText> & { aim: ReturnType<typeof otherAim> };
  // The tags you already use, for a goal of your own.
  tags?: string[];
  tag?: string;
  // The group's name, for a goal everyone in it does.
  group?: string;
  // Set for a new goal, which can be shared right away.
  home?: Home;
  exists?: boolean;
  daily?: boolean;
  started?: boolean;
  title: string;
  target?: string;
  color: GoalColor;
  photo?: PhotoSource;
  fade?: boolean;
  finishBy?: string;
  checkInDay?: number;
  nudgeMe?: boolean;
  save: (fields: Omit<GoalFields, 'photo'> & { shot?: Shot; watchers: Watchers; tag: string }) => void;
}) {
  const [watchers, setWatchers] = useState<Watchers>({ pals: [], groups: [] });
  const background = useBackground(initial.photo, 'card', initial.fade);
  const [finishBy, setFinishBy] = useState(initial.finishBy);
  const [checkInDay, setCheckInDay] = useState(initial.checkInDay);
  const [nudgeMe, setNudgeMe] = useState(initial.nudgeMe ?? true);
  const [daily, setDaily] = useState(!!initial.daily);
  const [tag, setTag] = useState(initial.tag ?? '');
  const [title, setTitle] = useState(initial.title);
  // A day and a week aim for different things, so each keeps its own words.
  const [here, setHere] = useState(initial.target ?? '');
  const [there, setThere] = useState(switching?.aim.text ?? '');
  const switched = !!switching && daily !== !!initial.daily;
  const target = switched ? there : here;
  const [color, setColor] = useState(initial.color);
  const c = usePalette();
  const aim = (
    <Animated.View key={daily ? 'day' : 'week'} entering={fadeIn()}>
      <Field
        label={group ? 'It counts when you… (optional)' : switched ? switching.aim.label : daily ? 'What makes a good day?' : 'This week’s target'}
        placeholder={group ? 'Ex. Finish 3 hours with your phone away' : daily ? 'Ex. Stay under my calorie goal' : 'What would progress look like?'}
        value={target}
        set={switched ? setThere : setHere}
      />
    </Animated.View>
  );
  if (background.cropping) return background.cropping;
  return (
    <Page title={group ? (exists ? 'Edit group goal' : 'Add group goal') : exists ? 'Edit goal' : 'Add goal'} back={back}>
      {group && (
        <Label color={c.muted}>
          Everyone in {group} does this together. The group streak grows only when everyone has done it.
        </Label>
      )}
      <Field
        label={group ? 'Our goal' : 'My goal'}
        placeholder={group ? 'Ex. Study at least 30 minutes' : 'What do you want to achieve?'}
        value={title} set={setTitle} />
      {!(exists && (group || practicing)) && (
        <View style={ui.tight}>
          {!practicing && (
            <Switcher
              options={['Weekly', 'Daily']}
              value={daily ? 'Daily' : 'Weekly'}
              select={(kind) => {
                setDaily(kind === 'Daily');
                setWatchers({ ...watchers, groups: [] });
              }}
            />
          )}
          <Animated.View key={daily ? 'day' : 'week'} entering={fadeIn()}>
            <Label kind="label" color={c.muted}>
              {group
                ? `Each person taps once ${daily ? 'a day' : 'a week'} when they’ve done it. You can’t switch this later.`
                : daily
                ? 'For habits. Tap once on each day you do it to build a run and earn badges.'
                : 'A goal can take as long as you need. You’ll set a small target and check in each week.'}
            </Label>
          </Animated.View>
        </View>
      )}
      {switching && (
        <Reveal on={switched}>
          <View style={ui.block}>
            <View style={[ui.panel, { backgroundColor: c.surface }]}>
              <Label kind="heading">{initial.daily ? 'Switching to weekly' : 'Switching to daily'}</Label>
              {switching.notes.map((note) => (
                <Label key={note}>{note}</Label>
              ))}
            </View>
            {switching.risk && <StreakRisk text={switching.risk} />}
          </View>
        </Reveal>
      )}
      {started ? <Reveal on={switched}>{aim}</Reveal> : aim}
      {!group && (
        <Reveal on={!daily}>
          <CheckInDay value={checkInDay} set={setCheckInDay} nudgeMe={nudgeMe} setNudgeMe={setNudgeMe} />
        </Reveal>
      )}
      <FinishBy value={finishBy} set={setFinishBy} />
      {!group && <TagPicker value={tag} set={setTag} tags={tags} />}
      <CardLook title={title} color={color} setColor={setColor} background={practicing ? undefined : background} />
      {home && <Sharing daily={daily} home={home} value={watchers} set={setWatchers} />}
      {notice}
      <Button
        primary
        label={switched ? `Save and switch to ${daily ? 'daily' : 'weekly'}` : exists ? 'Save changes' : 'Create goal'}
        disabled={busy || !title.trim()}
        onPress={() => save({ title: title.trim(), target: target.trim(), color, daily, fade: background.fade, finishBy: finishBy ?? null, ...(daily && exists ? {} : { checkInDay: daily ? null : (checkInDay ?? null), nudgeMe: !daily && nudgeMe }), shot: background.photo && { ...background.photo, frame: 'card' }, watchers, tag })}
      />
    </Page>
  );
}

function CheckInForm({
  goal,
  week,
  busy,
  notice,
  back,
  save,
  audience: watchers,
  toNext,
}: FormProps & {
  toNext: boolean;
  goal: SharedGoal;
  week: string;
  audience: string[];
  // The target is there only when the goal had none and one was written here.
  save: (entry: Omit<CheckInFields, 'photo'> & { shot?: Shot; target?: string }) => void;
}) {
  const old = goal.checkIns.find((e) => e.week === week);
  const [text, setText] = useState(old?.text ?? '');
  const [next, setNext] = useState(old?.next ?? '');
  const [met, setMet] = useState(old?.met);
  const [photo, setPhoto] = useState<Picture | undefined>(old?.photo);
  // Keep the week this form was opened in, even if midnight passes meanwhile.
  const [opened] = useState(week);
  const target = targetFor(goal, opened);
  const [aim, setAim] = useState('');
  const nextField = useRef<ComponentRef<typeof TextInput>>(null);
  useEffect(() => {
    if (!toNext) return;
    // A field can't be focused until the page has faded in.
    const timer = setTimeout(() => {
      nextField.current?.focus();
      if (Platform.OS === 'web') (nextField.current as unknown as HTMLElement)?.scrollIntoView({ block: 'center' });
    }, 230);
    return () => clearTimeout(timer);
  }, []);
  const c = usePalette();
  return (
    <Page title={old ? 'Edit check-in' : 'Check in'} back={back}>
      <Label kind="title">{goal.title}</Label>
      {target ? (
        <View style={ui.tight}>
          <Label color={c.muted}>This week’s target</Label>
          <Label>{target}</Label>
        </View>
      ) : (
        <Field label="This week’s target (optional)" placeholder="What did you aim to do?" value={aim} set={setAim} />
      )}
      <Field label="What I did" placeholder="How did it go?" max={1000} value={text} set={setText} />
      <View style={ui.tight}>
        <Label>{target || aim.trim() ? 'Did you hit your target?' : 'Did you make progress?'}</Label>
        <View style={ui.wrap}>
          {[true, false].map((answer) => (
            <Button
              key={String(answer)}
              label={answer ? 'Yes' : 'Not yet'}
              primary={met === answer}
              selected={met === answer}
              onPress={() => setMet(answer)}
            />
          ))}
        </View>
      </View>
      <Field label="Next week’s target" placeholder="One specific step" value={next} set={setNext} input={{ ref: nextField }} />
      {!practicing && <Photo image={photo} set={setPhoto} />}
      {watchers.length > 0 && (
        <Label color={c.muted}>{watchers.join(', ')} will see this check-in.</Label>
      )}
      {notice}
      <Button
        primary
        label="Save check-in"
        disabled={busy || met === undefined || !text.trim() || !next.trim()}
        onPress={() => save({ week: opened, text: text.trim(), met: !!met, next: next.trim(), shot: shotOf(photo), target: aim.trim() || undefined })}
      />
    </Page>
  );
}
