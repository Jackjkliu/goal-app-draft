import { Pressable } from './ui';
import { useState } from 'react';
import { Avatar, Bell } from './NetworkUI';
import { Identity } from './ProfileEditor';
import type { Draft } from './data';
import { fadeIn } from './ui';
import { Platform, View, StyleSheet, type ViewStyle } from 'react-native';
import Animated, {
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
  useReducedMotion,
  type SharedValue,
} from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import { Artwork, Icon } from './Artwork';
import { ui, Label, Button, TabTitle } from './ui';
import { DailyTag } from './DailyGoal';
import { usePalette, cardColor, contrast, goalText, inkOn, photo, space as s, radius } from './theme';
import type { Goal } from './data';
import { privateGoal, streak } from './goalRules';

export type Actions = {
  open: (g: Goal) => void;
  check: (g: Goal) => void;
  edit: (g: Goal) => void;
  audience: (g: Goal) => string;
};
export function Visibility({ goal, name, ink }: { goal: Goal; name: string; ink: string }) {
  return (
    <View style={ui.row}>
      <Icon name={privateGoal(goal) ? 'lock' : 'people'} color={ink} n={16} />
      <Label color={ink} kind="label">
        {name}
      </Label>
    </View>
  );
}

export function Card({
  g,
  list,
  index,
  scroll,
  actions,
}: {
  g: Goal;
  list: boolean;
  index: number;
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
  const stack = !list && !reduced;
  const web = Platform.OS === 'web';
  const motion = useAnimatedStyle(() => {
    if (web || !stack || !top) return { transform: [{ translateY: 0 }] };
    return { transform: [{ translateY: Math.max(0, scroll.value - top + inset) }] };
  });
  const done = g.daily ? g.daily.done : !!current;
  const label = g.daily ? (done ? 'Done today' : 'I did it today') : current ? 'Edit check-in' : 'Check in';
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
        <>
          <Artwork picture={g.image} />
          <LinearGradient
            colors={photo.shade}
            locations={[0, 0.18, 0.54]}
            style={StyleSheet.absoluteFill}
          />
        </>
      )}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={g.title}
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
            <Visibility goal={g} name={actions.audience(g)} ink={ink} />
          </View>
          {g.daily && <DailyTag ink={ink} />}
          <Icon name="right" n={18} color={ink} />
        </View>
        <Label kind={list ? 'heading' : 'title'} color={ink} lines={list ? 2 : 3}>
          {g.title}
        </Label>
        {!!g.daily?.run && (
          <Label kind="label" color={ink}>
            {g.daily.run} {g.daily.run === 1 ? 'day' : 'days'} in a row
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
              {g.daily ? 'A good day means' : 'This week'}
            </Label>
            <Label color={ink} lines={2}>
              {g.target}
            </Label>
          </View>
        )}
      </Pressable>
      <View
        style={[ui.wrap, { paddingHorizontal: list ? s.lg : s.xl, paddingBottom: list ? s.lg : s.xl }]}
      >
        {!g.target && !g.daily && <Button label="Set weekly target" onPress={() => actions.edit(g)} />}
        <Button
          primary={solid}
          label={label}
          icon={done ? 'check' : undefined}
          onPress={() => actions.check(g)}
        />
      </View>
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
