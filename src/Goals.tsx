import { viewerText } from './goalRules';
import { useEffect, useState } from 'react';
import {
  BackHandler,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  View,
  StyleSheet,
} from 'react-native';
import Animated, { FadeIn, FadeInRight, useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getDraftData, newGoal, type Goal } from './data';
import { FontContext, useAppFonts } from './fonts';
import { Artwork } from './Artwork';
import { Deck, Visibility, type Actions } from './Deck';
import { CheckIn, GoalForm, Sharing } from './Forms';
import { FriendList, Network, Tabs, type Tab } from './Network';
import { Activity, Profile } from './Activity';
import { Social } from './NetworkUI';
import type { Reactions } from './Groups';
import { requestFriend } from './activityRules';
import { ProfileEditor } from './ProfileEditor';
import { Notifications } from './Notifications';
import { Settings } from './Settings';
import { useLocalProfile } from './LocalProfile';
import { Page, Label, Button, Field, ui } from './ui';
import { cardColor, goals, photo, radius, space as s, usePalette } from './theme';

function SaveSheet({ close, create }: { close: () => void; create: (name: string) => void }) {
  const [name, set] = useState('');
  const c = usePalette(),
    insets = useSafeAreaInsets();
  return (
    <Modal transparent animationType="fade" onRequestClose={close}>
      <KeyboardAvoidingView
        style={{ flex: 1, backgroundColor: photo.scrim, justifyContent: 'flex-end' }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          keyboardShouldPersistTaps="handled"
          style={{
            flexGrow: 0,
            maxHeight: '95%',
            backgroundColor: c.surface,
            borderTopLeftRadius: radius.card,
            borderTopRightRadius: radius.card,
          }}
          contentContainerStyle={{ padding: s.xl, paddingBottom: s.xl + insets.bottom, gap: s.lg }}
        >
          <Label kind="title">Make it yours</Label>
          <Label color={c.muted}>Your profile and goals stay on this device.</Label>
          <Field label="Display name" placeholder="Any name" value={name} set={set} multi={false} />
          <Button primary label="Save name" onPress={() => create(name.trim())} />
          <Button label="Maybe later" onPress={close} />
        </ScrollView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function Entries({ goal }: { goal: Goal }) {
  const [index, select] = useState<number | null>(0);
  const entry = index === null ? null : goal.entries[index];
  const c = usePalette(),
    reduced = useReducedMotion();
  return (
    <View style={ui.block}>
      <Label kind="heading">Check-ins</Label>
      {!goal.entries.length && <Label color={c.muted}>Your first check-in will appear here.</Label>}
      <View style={ui.wrap}>
        {goal.entries.map(({ week }, i) => (
          <Button
            key={week}
            selected={index === i}
            primary={index === i}
            onPress={() => select(index === i ? null : i)}
            label={week === 0 ? 'This week' : week === 1 ? 'Last week' : week + ' weeks ago'}
          />
        ))}
      </View>
      {entry && (
        <Animated.View
          key={entry.week}
          entering={FadeIn.duration(180)}
          style={[ui.panel, { backgroundColor: c.surface }]}
        >
          {entry.image && (
            <View style={ui.picture}>
              <Animated.View
                entering={
                  reduced
                    ? FadeIn.duration(200)
                    : FadeInRight.duration(220).withInitialValues({ transform: [{ translateX: 32 }] })
                }
                style={StyleSheet.absoluteFill}
              >
                <Artwork picture={entry.image} />
              </Animated.View>
            </View>
          )}
          <Label kind="label" color={entry.met ? c.success : c.muted}>
            {entry.met ? 'Target met' : 'Target still in progress'}
          </Label>
          <Label>{entry.text}</Label>
          <Label color={c.muted}>Next target · {entry.next}</Label>
        </Animated.View>
      )}
    </View>
  );
}

type Screen = 'deck' | 'detail' | 'edit' | 'check' | 'share' | 'profile' | 'notifications' | 'friends';
export function Goals({ initial, startTab }: { initial?: string; startTab?: Tab }) {
  const fonts = useAppFonts(),
    c = usePalette();
  const { saved, commit } = useLocalProfile();
  const [sample, setData] = useState(() => getDraftData(initial));
  const data = { ...sample, ...saved };
  const { username, avatar, cover, goals: cards } = data;
  const snapshot = { username, avatar, cover, goals: cards };
  const [firstVisit] = useState(!saved);
  const [tab, setTab] = useState<Tab>(startTab ?? 'Goals');
  const [person, view] = useState<string>();
  const [reactions, react] = useState<Reactions>({});
  const profile = (name: string) => (name === 'me' ? setTab('Me') : view(name));
  const [settings, openSettings] = useState(false);
  const [selected, pick] = useState(cards[0]);
  const [screen, show] = useState<Screen>('deck');
  const [returnTo, origin] = useState<Screen>('deck');
  const [list, setList] = useState(false);
  const [offer, setOffer] = useState(false);
  const [sharing, setSharing] = useState(selected);
  useEffect(() => {
    if (!firstVisit || startTab) return;
    if (initial) commit(snapshot, () => {});
    const timer = setTimeout(() => setOffer(true), 950);
    return () => clearTimeout(timer);
  }, []);
  function back() {
    if (screen === 'notifications') {
      setData((prev) => ({
        ...prev,
        notices: prev.notices.map((notice) => ({ ...notice, unread: false })),
      }));
    }
    show(screen === 'edit' || screen === 'check' || screen === 'share' ? returnTo : 'deck');
  }
  useEffect(() => {
    const listener = BackHandler.addEventListener('hardwareBackPress', () => {
      if (screen === 'deck') return false;
      back();
      return true;
    });
    return () => listener.remove();
  }, [screen, returnTo]);
  function go(goal: Goal, next: Screen) {
    origin(screen);
    pick(goal);
    show(next);
  }
  function save(g: Goal) {
    g = { ...g, updated: Date.now() };
    const goals = cards.some((item) => item.id === g.id)
      ? cards.map((item) => (item.id === g.id ? g : item))
      : [g, ...cards];
    commit({ ...snapshot, goals }, () => {
      pick(g);
      show('detail');
    });
  }
  const actions: Actions = {
    open: (g) => go(g, 'detail'),
    edit: (g) => go(g, 'edit'),
    check: (g) => go(g, 'check'),
    audience: (g) => ({
      pals: g.pals,
      groups: data.groups.filter((group) => g.groups.includes(group.id)).map((group) => group.name),
    }),
  };
  const props = { goal: selected, save, back, data, cards };
  const home = screen === 'deck' && !settings;
  const add = () => actions.edit(newGoal('', String(cards.length)));
  if (!fonts.loaded) return null;
  return (
    <FontContext.Provider value={fonts}>
      <Social.Provider
        value={{
          profile,
          notifications: () => show('notifications'),
          unread: data.notices.some((n) => n.unread),
          reactions,
          react: (key, r) => react((prev) => ({ ...prev, [key]: r })),
        }}
      >
        <View
          aria-hidden={!!person}
          importantForAccessibility={person ? 'no-hide-descendants' : 'auto'}
          style={{ flex: 1, width: '100%', maxWidth: 600, alignSelf: 'center', backgroundColor: c.bg }}
        >
          {home && tab === 'Goals' && (
            <Activity
              data={data}
              cards={cards}
              settings={() => openSettings(true)}
              add={add}
              actions={actions}
            />
          )}
          {tab === 'Me' && (
            <View style={home ? ui.fill : { display: 'none', flex: 1 }}>
              <Deck
                data={data}
                editProfile={() => show('profile')}
                friends={() => show('friends')}
                key={String(list)}
                cards={cards}
                actions={actions}
                list={list}
                change={() => setList(!list)}
                settings={() => openSettings(true)}
                add={add}
              />
            </View>
          )}
          {screen === 'notifications' && <Notifications data={data} back={back} />}
          {screen === 'friends' && (
            <Page title="Friends" back={back}>
              <FriendList data={data} />
            </Page>
          )}
          {screen === 'profile' && (
            <ProfileEditor
              data={{ ...data, goals: cards }}
              back={back}
              save={(details) => commit({ ...details, goals: cards }, back)}
            />
          )}
          {screen === 'detail' && (
            <Page
              title="Goal"
              back={back}
              action={
                <Button icon="edit" label="Edit goal" compact onPress={() => actions.edit(selected)} />
              }
            >
              {selected.image && (
                <View style={ui.picture}>
                  <Artwork picture={selected.image} />
                </View>
              )}
              <View style={ui.tight}>
                <View
                  style={[
                    ui.row,
                    { borderLeftWidth: 4, borderLeftColor: cardColor(selected.color), paddingLeft: s.md },
                  ]}
                >
                  <Label kind="title">{selected.title}</Label>
                </View>
                <Visibility {...actions.audience(selected)} ink={c.muted} />
              </View>
              <View style={[ui.panel, { backgroundColor: c.surface }]}>
                <Label color={c.muted}>This week’s target</Label>
                {selected.target ? (
                  <Label kind="heading">{selected.target}</Label>
                ) : (
                  <Button label="Set weekly target" onPress={() => actions.edit(selected)} />
                )}
                <Button
                  primary
                  label={selected.entries.some((e) => e.week === 0) ? 'Edit check-in' : 'Check in'}
                  onPress={() => actions.check(selected)}
                />
              </View>
              <Button
                label="Manage visibility"
                icon="people"
                onPress={() => {
                  setSharing(selected);
                  go(selected, 'share');
                }}
              />
              <Entries goal={selected} />
            </Page>
          )}
          {screen === 'share' && (
            <Page title="Visibility" back={back}>
              <Sharing data={data} cards={cards} goal={sharing} save={setSharing} />
              <Button primary label="Save visibility" onPress={() => save(sharing)} />
            </Page>
          )}
          {screen === 'edit' && <GoalForm {...props} />}
          {screen === 'check' && <CheckIn {...props} />}
          <Network
            data={data}
            cards={cards}
            active={tab === 'Network' && home}
            settings={() => openSettings(true)}
            addPal={(name) => setData({ ...sample, pals: [name, ...data.pals] })}
          />
          {settings && (
            <Settings
              cards={cards}
              data={data}
              audience={(g) => viewerText(actions.audience(g))}
              close={() => openSettings(false)}
              save={(changed) =>
                commit(
                  { ...snapshot, goals: cards.map((g) => (g.id === changed.id ? changed : g)) },
                  () => {},
                )
              }
            />
          )}
          {home && <Tabs tab={tab} change={setTab} />}
          {offer && home && !person && (
            <SaveSheet
              close={() => setOffer(false)}
              create={(name) => {
                setOffer(false);
                if (name) commit({ ...snapshot, username: name }, () => {});
              }}
            />
          )}
        </View>
        {person && (
          <Profile
            data={data}
            name={person}
            close={() => view(undefined)}
            add={() => setData((current) => requestFriend(current, person))}
          />
        )}
      </Social.Provider>
    </FontContext.Provider>
  );
}
