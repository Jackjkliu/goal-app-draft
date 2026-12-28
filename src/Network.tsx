import { Pressable } from './ui';
import { useEffect, useState } from 'react';
import { BackHandler, Platform, ScrollView, Text, View } from 'react-native';
import { Icon } from './Artwork';
import { Label, Button, Page, ui, TabTitle } from './ui';
import { Avatar, Switcher, Person, Bell } from './NetworkUI';
import { GroupCards, GroupPage, type Ballots } from './Groups';
import { PalPicker } from './PalPicker';
import type { Draft, Goal, Group } from './data';
import { sharedWeeks } from './networkRules';
import { radius, size, space as s, usePalette } from './theme';
import { useType } from './fonts';
import Animated, { FadeIn, FadeInDown, useReducedMotion, ReduceMotion } from 'react-native-reanimated';
import { Nudge, type Note } from './Nudge';

function Invite({ link, back }: { link: string; back: () => void }) {
  const [copied, setCopied] = useState(false);
  const c = usePalette(),
    f = useType();
  async function copy() {
    try {
      if (navigator.clipboard) await navigator.clipboard.writeText(link);
      else {
        const input = document.createElement('textarea');
        input.value = link;
        document.body.appendChild(input);
        try {
          input.select();
          input.setSelectionRange(0, link.length);
          if (!document.execCommand('copy')) return;
        } finally {
          input.remove();
        }
      }
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }
  return (
    <Page title="Invite a friend" back={back}>
      <Label kind="title">Your invite link</Label>
      <Label color={c.muted}>
        This sample link shows how invitations will work. It won’t connect accounts or send a message.
      </Label>
      <Text
        selectable
        style={{
          color: c.text,
          fontFamily: f.sans,
          fontSize: size.body,
          backgroundColor: c.surface,
          padding: s.lg,
          borderRadius: radius.input,
        }}
      >
        {link}
      </Text>
      {Platform.OS === 'web' && (
        <Button primary label={copied ? 'Copied' : 'Copy link'} onPress={copy} />
      )}
      <Label kind="label" color={c.muted}>
        You can also press and hold the link to copy it.
      </Label>
    </Page>
  );
}

export function FriendList({ data }: { data: Draft }) {
  const c = usePalette();
  return (
    <View style={ui.block}>
      {data.friends.map((name) => (
        <Person key={name} name={name}>
          <Avatar name={name} data={data} />
          <View style={ui.fill}>
            <Label>{name}</Label>
          </View>
          {data.pals.includes(name) && (
            <Label color={c.muted} kind="label">
              Pal
            </Label>
          )}
          <Icon name="right" color={c.muted} n={16} />
        </Person>
      ))}
      {!data.friends.length && <Label color={c.muted}>Accepted friends will appear here.</Label>}
    </View>
  );
}

export function Network({
  data,
  cards,
  active,
  addPal,
  settings,
}: {
  data: Draft;
  cards: Goal[];
  active: boolean;
  addPal: (name: string) => void;
  settings: () => void;
}) {
  const [tab, select] = useState('Friends');
  const [group, open] = useState<Group>();
  const [screen, show] = useState<'home' | 'picker' | 'invite'>('home');
  const [notes, setNotes] = useState<Record<string, Note>>({});
  const [recipient, compose] = useState<string>();
  const [added, markAdded] = useState<string>();
  const reduced = useReducedMotion();
  useEffect(() => {
    if (!added) return;
    const timer = setTimeout(() => markAdded(undefined), 2200);
    return () => clearTimeout(timer);
  }, [added]);
  const [ballots, vote] = useState<Ballots>({});
  const c = usePalette();
  const back = () => {
    compose(undefined);
    open(undefined);
    show('home');
  };
  useEffect(() => {
    if (!active) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!recipient && !group && screen === 'home') return false;
      back();
      return true;
    });
    return () => sub.remove();
  }, [active, group, screen, recipient]);
  if (!active) return null;
  if (recipient)
    return (
      <Nudge
        data={data}
        name={recipient}
        previous={notes[recipient]}
        back={back}
        send={(note) => {
          setNotes({ ...notes, [recipient]: note });
          back();
        }}
      />
    );
  if (group)
    return (
      <GroupPage
        group={group}
        data={data}
        cards={cards}
        back={back}
        ballots={ballots}
        cast={(name) => vote({ ...ballots, [group.id]: name })}
      />
    );
  if (screen === 'invite') return <Invite back={back} link={data.invite} />;
  if (screen === 'picker')
    return (
      <PalPicker
        data={data}
        pals={data.pals}
        back={back}
        add={(name) => {
          markAdded(name);
          addPal(name);
          back();
        }}
      />
    );
  const pals = data.pals;
  const others = data.friends.filter((name) => !pals.includes(name));
  return (
    <Animated.View entering={FadeIn.duration(220).reduceMotion(ReduceMotion.Never)} style={ui.fill}>
      <View style={[ui.header, ui.row]}>
        <View style={ui.fill}>
          <TabTitle>Network</TabTitle>
        </View>
        <Bell />
        <Button icon="settings" compact label="Settings" onPress={settings} />
      </View>
      <View style={{ paddingHorizontal: s.side, paddingBottom: s.sm }}>
        <Switcher options={['Friends', 'Groups']} value={tab} select={select} />
      </View>
      <Animated.ScrollView entering={FadeIn.duration(180)} key={tab} contentContainerStyle={ui.content}>
        {tab === 'Groups' ? (
          <GroupCards data={data} cards={cards} open={open} />
        ) : (
          <>
            <View style={ui.block}>
              <View style={ui.row}>
                <View style={ui.fill}>
                  <Label kind="title">Pals</Label>
                </View>
                {!!others.length && <Button label="Choose a pal" onPress={() => show('picker')} />}
              </View>
              {pals.map((name) => {
                const checked = Object.values(data.posts).some((posts) =>
                  posts.some((p) => p.owner === name && p.week === 0),
                );
                const weeks = sharedWeeks(name, data.history, cards, checked);
                const done = notes[name];
                return (
                  <Animated.View
                    key={name}
                    entering={
                      name !== added
                        ? undefined
                        : reduced
                          ? FadeIn.duration(200).reduceMotion(ReduceMotion.Never)
                          : FadeInDown.duration(240).withInitialValues({
                              transform: [{ translateY: 8 }],
                            })
                    }
                    style={[ui.panel, { backgroundColor: c.surface }]}
                  >
                    <View style={ui.wrap}>
                      <View style={{ flexGrow: 1, flexBasis: 188 }}>
                        <Person name={name}>
                          <Avatar name={name} data={data} n={52} />
                          <View style={[ui.fill, { gap: s.xs }]}>
                            <Label>{name}</Label>
                            <View style={ui.row}>
                              <Icon name="flame" color={c.shared} n={18} />
                              <Label kind="label" color={c.shared}>
                                {weeks} {weeks === 1 ? 'week' : 'weeks'} together
                              </Label>
                            </View>
                          </View>
                        </Person>
                      </View>
                      <Button label={done ? 'View nudge' : 'Nudge'} onPress={() => compose(name)} />
                    </View>
                    {added === name && (
                      <Label color={c.success} kind="label">
                        Added to your pals
                      </Label>
                    )}
                    {done && (
                      <Label kind="label" color={c.muted}>
                        Nudge preview saved · no message sent
                      </Label>
                    )}
                  </Animated.View>
                );
              })}
            </View>
            <View style={ui.block}>
              <View style={ui.row}>
                <View style={ui.fill}>
                  <Label kind="heading">All friends · {data.friends.length}</Label>
                </View>
                <Button
                  primary
                  icon="add"
                  compact
                  label="Invite a friend"
                  onPress={() => show('invite')}
                />
              </View>
              <FriendList data={data} />
              <Button icon="add" label="Invite link" onPress={() => show('invite')} />
            </View>
          </>
        )}
      </Animated.ScrollView>
    </Animated.View>
  );
}

const tabs = ['Goals', 'Me', 'Network'] as const;
export type Tab = (typeof tabs)[number];
export function Tabs({ tab, change }: { tab: Tab; change: (next: Tab) => void }) {
  const c = usePalette();
  return (
    <View
      style={[
        ui.row,
        {
          paddingHorizontal: s.md,
          paddingVertical: s.sm,
          borderTopColor: c.raised,
          borderTopWidth: 1,
          backgroundColor: c.surface,
        },
      ]}
    >
      {tabs.map((name) => {
        const active = tab === name;
        return (
          <Pressable
            key={name}
            accessibilityRole="tab"
            accessibilityLabel={name}
            accessibilityState={{ selected: active }}
            style={[
              ui.button,
              ui.fill,
              { flexDirection: 'column', gap: s.xs, backgroundColor: active ? c.raised : c.surface },
            ]}
            onPress={() => change(name)}
          >
            <Icon
              name={name === 'Goals' ? 'goal' : name === 'Me' ? 'me' : 'people'}
              color={active ? c.text : c.muted}
              n={20}
            />
            <Label kind="label" color={active ? c.text : c.muted}>
              {name}
            </Label>
          </Pressable>
        );
      })}
    </View>
  );
}
