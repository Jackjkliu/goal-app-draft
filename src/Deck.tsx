import { Pressable } from './ui';
import { useEffect, useState } from 'react';
import { Avatar, Bell } from './NetworkUI';
import { Identity } from './ProfileEditor';
import type { Draft } from './data';
import { fadeIn } from './ui';
import { Platform, StyleSheet, View, type ViewStyle } from 'react-native';
import Animated, {
  ReduceMotion,
  withTiming,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
  useReducedMotion,
  type SharedValue,
} from 'react-native-reanimated';
import { Icon, OnPhoto } from './Artwork';
import { Backdrop } from './GoalLook';
import { ui, Label, Button, TabTitle } from './ui';
import { DailyTag } from './DailyGoal';
import { usePalette, cardColor, contrast, goalText, inkOn, photo, space as s, radius } from './theme';
import type { Goal } from './data';
import { shortNames, streak, type Viewers } from './goalRules';

export type Actions = {
  open: (g: Goal) => void;
  check: (g: Goal) => void;
  edit: (g: Goal) => void;
  audience: (g: Goal) => Viewers;
  pin?: (g: Goal) => void;
};
// Friends and groups each get their own icon, side by side while they fit.
export function Visibility({ pals, groups, ink, lead = '' }: Viewers & { ink: string; lead?: string }) {
  const rows = [
    { icon: 'people', kind: 'Friends', text: pals.length ? lead + shortNames(pals) : '' },
    { icon: 'group', kind: 'Groups', text: shortNames(groups) },
    { icon: 'lock', kind: 'Visibility', text: pals.length || groups.length ? '' : 'Only you' },
  ] as const;
  return (
    <View style={[ui.wrap, { columnGap: s.lg, rowGap: s.xs }]}>
      {rows.map(
        ({ icon, kind, text }) =>
          !!text && (
            <View key={icon} accessible accessibilityLabel={kind + ': ' + text} style={[ui.row, { maxWidth: '100%' }]}>
              <Icon name={icon} color={ink} n={16} />
              <Label color={ink} kind="label">
                {text}
              </Label>
            </View>
          ),
      )}
    </View>
  );
}

// The filled pin fades in over the outline.
function PinButton({ pinned, title, press }: { pinned: boolean; title: string; press: () => void }) {
  const c = usePalette();
  const full = useSharedValue(pinned ? 1 : 0);
  useEffect(() => {
    full.value = withTiming(pinned ? 1 : 0, { duration: 210, reduceMotion: ReduceMotion.Never });
  }, [pinned, full]);
  const style = useAnimatedStyle(() => ({ opacity: full.value }));
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={(pinned ? 'Unpin ' : 'Pin ') + title}
      accessibilityState={{ selected: pinned }}
      onPress={press}
      style={[ui.button, { backgroundColor: c.raised }]}
    >
      <View>
        <Icon name="pin" color={c.text} n={20} />
        <Animated.View style={[StyleSheet.absoluteFill, style]}>
          <Icon name="pinned" color={c.text} n={20} />
        </Animated.View>
      </View>
    </Pressable>
  );
}

export function Card({
  g,
  list,
  index,
  from = 0,
  scroll,
  actions,
  still,
  bare,
}: {
  // Outside the stack, where cards don't slide over each other.
  still?: boolean;
  // Without its button and arrow, on the goal's own page.
  bare?: boolean;
  g: Goal;
  list: boolean;
  index: number;
  // How far down the page the cards start.
  from?: number;
  scroll: SharedValue<number>;
  actions: Actions;
}) {
  const c = usePalette();
  const [top, setTop] = useState(0);
  const reduced = useReducedMotion();
  const ink = list ? c.text : g.image ? photo.ink : inkOn(cardColor(g.color));
  // The main button is only solid where it stands out from the card.
  const solid =
    list || (c.isDark ? !!g.image || contrast(c.text, cardColor(g.color)) > 1.25 : ink === goalText);
  const current = g.entries.find((e) => e.week === 0);
  const inset = Math.min(index, 5) * 10 + 4;
  const stack = !list && !reduced && !still;
  const web = Platform.OS === 'web';
  const motion = useAnimatedStyle(() => {
    if (web || !stack || !top) return { transform: [{ translateY: 0 }] };
    return { transform: [{ translateY: Math.max(0, scroll.value - from - top + inset) }] };
  });
  const done = g.group ? g.group.done : g.daily ? g.daily.done : !!current;
  const when = g.group && !g.group.daily ? 'this week' : 'today';
  const label = g.group ? (done ? 'Done ' : 'I did it ') + when : g.daily ? (done ? 'Done today' : 'I did it today') : current ? 'Edit check-in' : 'Check in';
  return (
    <Animated.View
      onLayout={web ? undefined : (e) => setTop(e.nativeEvent.layout.y)}
      style={[
        {
          backgroundColor: list ? c.surface : cardColor(g.color),
          borderRadius: radius.card,
          overflow: 'hidden',
        },
        web && stack ? ({ position: 'sticky', top: inset } as unknown as ViewStyle) : undefined,
        !web && motion,
      ]}
    >
      {!list && g.image && (
        <Backdrop picture={g.image} fade={g.fade} />
      )}
      <OnPhoto.Provider value={!list && !!g.image && g.fade === false}>
        <Pressable
          disabled={bare}
          accessibilityRole={bare ? undefined : 'button'}
          accessibilityLabel={bare ? undefined : g.title}
          onPress={() => actions.open(g)}
          style={{
            padding: list ? s.lg : s.xl,
            paddingBottom: s.md,
            gap: s.md,
            minHeight: list ? 0 : 204,
            justifyContent: !list && !g.image ? 'space-between' : 'flex-end',
          }}
        >
          {!list && g.image && <View style={{ height: 110 }} />}
          <View style={ui.row}>
            {list && (
              <View
                style={{
                  height: 14,
                  width: 14,
                  borderRadius: 7,
                  backgroundColor: cardColor(g.color),
                  borderWidth: 1,
                  borderColor: c.muted,
                }}
              />
            )}
            <View style={ui.fill}>
              <Visibility {...actions.audience(g)} ink={ink} />
            </View>
            {g.group && <DailyTag ink={ink} text="Group" />}
            {(g.daily || g.group?.daily) && <DailyTag ink={ink} />}
            {!bare && <Icon name="right" n={18} color={ink} />}
          </View>
          <Label kind={list ? 'heading' : 'title'} color={ink} lines={list ? 2 : 3}>
            {g.title}
          </Label>
          {!!g.tag && (
            <View style={{ alignSelf: 'flex-start' }}>
              <DailyTag ink={ink} text={g.tag} />
            </View>
          )}
          {!!g.daily?.run && (
            <Label kind="label" color={ink}>
              {g.daily.run} {g.daily.run === 1 ? 'day' : 'days'} in a row
            </Label>
          )}
          {g.group && (
            <Label kind="label" color={ink}>
              {g.group.status}
            </Label>
          )}
          {!!g.finish && (
            <Label kind="label" color={ink}>
              {g.finish}
            </Label>
          )}
          {!!g.target && (
            <View style={{ gap: s.xs }}>
              <Label kind="label" color={ink}>
                {g.group ? 'It counts when you' : g.daily ? 'A good day means' : 'This week'}
              </Label>
              <Label color={ink} lines={2}>
                {g.target}
              </Label>
            </View>
          )}
        </Pressable>
      </OnPhoto.Provider>
      {bare ? (
        <View style={{ height: s.sm }} />
      ) : (
      <View
        style={[ui.row, { alignItems: 'flex-end', paddingHorizontal: list ? s.lg : s.xl, paddingBottom: list ? s.lg : s.xl }]}
      >
        <View style={[ui.wrap, ui.fill]}>
          {!g.target && !g.daily && !g.group && <Button label="Set weekly target" onPress={() => actions.edit(g)} />}
          <Button
            primary={solid}
            label={label}
            icon={done ? 'check' : undefined}
            onPress={() => actions.check(g)}
          />
        </View>
        {actions.pin && (
          <PinButton pinned={!!g.pinned} title={g.title} press={() => actions.pin?.(g)} />
        )}
      </View>
      )}
    </Animated.View>
  );
}
export function Deck({
  editProfile,
  friends,
  data,
  cards,
  actions,
  list,
  change,
  add,
  settings,
}: {
  data: Draft;
  editProfile: () => void;
  friends: () => void;
  cards: Goal[];
  actions: Actions;
  list: boolean;
  change: () => void;
  add: () => void;
  settings: () => void;
}) {
  const c = usePalette();
  const scroll = useSharedValue(0);
  const handler = useAnimatedScrollHandler((e) => {
    scroll.value = e.contentOffset.y;
  });
  return (
    <Animated.View entering={fadeIn()} style={ui.fill}>
      <View style={[ui.header, ui.row]}>
        <View style={ui.fill}>
          <TabTitle>Me</TabTitle>
        </View>
        <Bell />
        <Button label="Settings" icon="settings" compact onPress={settings} />
        <Button label="Add goal" icon="add" compact primary onPress={add} />
      </View>
      <Animated.ScrollView
        onScroll={Platform.OS === 'web' ? undefined : handler}
        scrollEventThrottle={16}
        removeClippedSubviews={false}
        contentContainerStyle={{ paddingHorizontal: s.side, paddingBottom: s.wide, gap: s.lg }}
      >
        <View style={ui.tight}>
          <Identity
            data={{ ...data, goals: cards }}
            face={<Avatar data={data} name="me" n={76} />}
            friends={friends}
          />
          <View style={ui.row}>
            <View style={ui.fill}>
              <Button label="Edit profile" icon="edit" onPress={editProfile} />
            </View>
            <Button
              label={list ? 'Show stack' : 'Show list'}
              icon={list ? 'stack' : 'list'}
              compact
              onPress={change}
            />
          </View>
        </View>
        <View style={[ui.wrap, { paddingBottom: s.sm }]}>
          {[false, true].map((personal) => {
            const color = personal ? c.personal : c.shared;
            const count = streak(cards, personal);
            return (
              <View key={String(personal)} style={[ui.row, { flexGrow: 1 }]}>
                <Icon name="flame" n={30} color={color} />
                <View style={ui.tight}>
                  <View style={ui.row}>
                    {personal && <Icon name="lock" n={14} color={c.muted} />}
                    <Label kind="label" color={c.muted}>
                      {personal ? 'Private streak' : 'Public streak'}
                    </Label>
                  </View>
                  <Label kind="heading">
                    {count} {count === 1 ? 'week' : 'weeks'}
                  </Label>
                </View>
              </View>
            );
          })}
        </View>
        {cards.map((g, i) => (
          <Card key={g.id} g={g} index={i} scroll={scroll} list={list} actions={actions} />
        ))}
      </Animated.ScrollView>
    </Animated.View>
  );
}
