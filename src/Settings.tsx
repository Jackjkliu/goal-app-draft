import { Pressable } from './ui';
import { useLocalProfile } from './LocalProfile';
import { useEffect, useState } from 'react';
import { BackHandler, View } from 'react-native';
import Animated, {
  interpolateColor,
  Easing,
  useAnimatedStyle,
  FadeIn,
  useSharedValue,
  withTiming,
  useReducedMotion,
} from 'react-native-reanimated';
import { Icon } from './Artwork';
import { Label, Button, Page, ui } from './ui';
import { Sharing } from './Forms';
import { privateGoal } from './goalRules';
import { flames, usePreferences, usePalette, space as s, radius, walls, type Flame, type Wall } from './theme';
import type { Draft, Goal } from './data';

function ThemeButton() {
  const c = usePalette(),
    { update } = usePreferences();
  const reduced = useReducedMotion();
  const p = useSharedValue(c.isDark ? 1 : 0);
  useEffect(() => {
    p.value = withTiming(c.isDark ? 1 : 0, { duration: reduced ? 0 : 220 });
  }, [c.isDark, reduced, p]);
  const rays = useAnimatedStyle(() => ({
    opacity: 1 - p.value,
    transform: [{ rotate: p.value * 30 + 'deg' }, { scale: 1 - p.value * 0.45 }],
  }));
  const sun = useAnimatedStyle(() => ({ transform: [{ scale: 1 + 0.7 * p.value }] }));
  const mask = useAnimatedStyle(() => ({
    transform: [{ translateX: 23 - 18 * p.value }, { translateY: -23 + 18 * p.value }],
  }));
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={c.isDark ? 'Use light mode' : 'Use dark mode'}
      onPress={() => update({ mode: c.isDark ? 'Light' : 'Dark' })}
      style={[ui.button, { backgroundColor: c.raised, overflow: 'hidden', width: 44, height: 44 }]}
    >
      <Animated.View style={[{ position: 'absolute', width: 24, height: 24 }, rays]}>
        {Array.from({ length: 8 }, (_, i) => (
          <View
            key={i}
            style={{
              position: 'absolute',
              width: 24,
              height: 24,
              transform: [{ rotate: i * 45 + 'deg' }],
            }}
          >
            <View style={{ width: 2, height: 4, left: 11, borderRadius: 1, backgroundColor: c.text }} />
          </View>
        ))}
      </Animated.View>
      <Animated.View
        style={[{ width: 12, height: 12, borderRadius: 6, backgroundColor: c.text }, sun]}
      />
      <Animated.View
        style={[
          { position: 'absolute', width: 18, height: 18, borderRadius: 9, backgroundColor: c.raised },
          mask,
        ]}
      />
    </Pressable>
  );
}

function FlameGrid({ labels }: { labels: typeof previewLabels }) {
  const [kind, choose] = useState<'shared' | 'personal' | 'daily' | 'trophy'>('shared');
  const c = usePalette(),
    { settings, update } = usePreferences();
  const name = labels[kind];
  const keys = Object.keys(flames) as Flame[];
  return (
    <View style={ui.tight}>
      <View style={{ gap: s.sm, marginBottom: s.sm }}>
        {/* Two to a row, in the same places as on Me. */}
        {([['shared', 'personal'], ['daily', 'trophy']] as const).map((pair) => (
          <View key={pair[0]} style={[ui.row, { gap: s.sm }]}>
            {pair.map((item) => {
              const label = labels[item];
              return (
                <Pressable
                  key={item}
                  accessibilityRole="button"
                  accessibilityLabel={item === 'trophy' ? label : label + ' streak'}
                  aria-pressed={item === kind}
                  accessibilityState={{ selected: item === kind }}
                  onPress={() => choose(item)}
                  style={[
                    ui.fill,
                    ui.tight,
                    {
                      alignItems: 'center',
                      paddingVertical: s.sm,
                      borderRadius: radius.input,
                      backgroundColor: kind === item ? c.raised : c.surface,
                    },
                  ]}
                >
                  <View style={ui.row}>
                    {label === 'Private' && <Icon name="lock" n={14} color={c.text} />}
                    <Label>{label}</Label>
                  </View>
                  <View style={ui.row}>
                    <Icon name={item === 'trophy' ? 'trophy' : 'flame'} color={c[settings[item]]} n={18} />
                    <Label color={c[settings[item]]} kind="label">
                      {flames[settings[item]]}
                    </Label>
                  </View>
                </Pressable>
              );
            })}
          </View>
        ))}
      </View>
      {[0, 5, 10].map((start) => (
        <View key={start} style={[ui.row, { gap: s.xs, justifyContent: 'space-between' }]}>
          {keys.slice(start, start + 5).map((key) => {
            const selected = settings[kind] === key;
            return (
              <Pressable
                key={key}
                accessibilityRole="button"
                accessibilityLabel={name + ' ' + flames[key]}
                aria-pressed={selected}
                accessibilityState={{ selected }}
                onPress={() => update({ [kind]: key })}
                style={[ui.button, { borderWidth: 1, borderColor: selected ? c.text : c.surface }]}
              >
                <View
                  style={{
                    backgroundColor: c[key],
                    borderRadius: radius.pill,
                    width: 32,
                    height: 32,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  {selected && (
                    <Animated.View entering={FadeIn.duration(180)}>
                      <Icon name="check" color={c.surface} n={18} />
                    </Animated.View>
                  )}
                </View>
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}

export function Toggle({ title, checked, toggle }: { title: string; checked: boolean; toggle: () => void }) {
  const c = usePalette();
  const progress = useSharedValue(checked ? 1 : 0);
  const reduced = useReducedMotion();
  useEffect(() => {
    progress.value = withTiming(checked ? 1 : 0, { duration: 210, easing: Easing.inOut(Easing.cubic) });
  }, [checked, progress]);
  const track = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(progress.value, [0, 1], [c.raised, c.text]),
  }));
  const knob = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(progress.value, [0, 1], [c.muted, c.bg]),
    transform: [{ translateX: 18 * (reduced ? Number(checked) : progress.value) }],
  }));
  return (
    <Pressable
      accessibilityRole="switch"
      aria-checked={checked}
      accessibilityLabel={title}
      accessibilityState={{ checked }}
      onPress={toggle}
      style={[ui.row, { minHeight: 44, justifyContent: 'space-between' }]}
    >
      <Label>{title}</Label>
      <Animated.View
        style={[
          {
            width: 46,
            height: 28,
            borderRadius: 14,
            padding: s.xs,
          },
          track,
        ]}
      >
        <Animated.View style={[{ width: 20, height: 20, borderRadius: 10 }, knob]} />
      </Animated.View>
    </Pressable>
  );
}

const previewLabels = { shared: 'Public', personal: 'Private', daily: 'Daily', trophy: 'Trophy' };
export function Look({ labels = previewLabels }: { labels?: typeof previewLabels }) {
  const c = usePalette(),
    { settings, update } = usePreferences();
  return (
    <>
      <View style={[ui.panel, { backgroundColor: c.surface }]}>
        <View style={ui.row}>
          <View style={ui.fill}>
            <Label kind="heading">Appearance</Label>
            <Label color={c.muted}>{c.isDark ? 'Dark' : 'Light'}</Label>
          </View>
          <ThemeButton />
        </View>
        <Toggle
          title="Use system theme"
          checked={settings.mode === 'System'}
          toggle={() =>
            update({ mode: settings.mode === 'System' ? (c.isDark ? 'Dark' : 'Light') : 'System' })
          }
        />
      </View>
      <View style={[ui.panel, { backgroundColor: c.surface }]}>
        <Label kind="heading">Streak and trophy colors</Label>
        <FlameGrid labels={labels} />
      </View>
    </>
  );
}

// Cozy or Basic, and the color of the room's walls.
export function RoomLook() {
  const c = usePalette(),
    { settings, update } = usePreferences();
  const cozy = settings.view === 'Cozy';
  return (
    <View style={[ui.panel, { backgroundColor: c.surface }]}>
      <Toggle title="Basic view" checked={!cozy} toggle={() => update({ view: cozy ? 'Basic' : 'Cozy' })} />
      <Label kind="label" color={c.muted}>
        {cozy
          ? 'Your goals grow as plants in a room. Turn on Basic for just the goals and numbers.'
          : 'Just your goals and numbers. Turn this off to see them grow as plants in a room.'}
      </Label>
      {cozy && (
        <View style={ui.tight}>
          <Label>Wall color</Label>
          <View style={ui.row}>
            {(Object.keys(walls) as Wall[]).map((key) => {
              const selected = settings.wall === key;
              return (
                <Pressable
                  key={key}
                  accessibilityRole="button"
                  accessibilityLabel={walls[key].name + ' walls'}
                  aria-pressed={selected}
                  accessibilityState={{ selected }}
                  onPress={() => update({ wall: key })}
                  style={[
                    ui.fill,
                    {
                      minHeight: 56,
                      alignItems: 'center',
                      justifyContent: 'center',
                      borderRadius: radius.input,
                      borderWidth: 2,
                      borderColor: selected ? c.text : c.surface,
                      backgroundColor: walls[key][c.isDark ? 'dark' : 'light'],
                    },
                  ]}
                >
                  <Label kind="label">{walls[key].name}</Label>
                </Pressable>
              );
            })}
          </View>
        </View>
      )}
    </View>
  );
}

export function NoticeToggles() {
  const { settings, update } = usePreferences();
  return (
    <>
      {(
        [
          ['reminders', 'Weekly check-in'],
          ['nudges', 'Pal nudges'],
          ['votes', 'Group votes'],
        ] as const
      ).map(([key, title]) => (
        <Toggle
          key={key}
          title={title}
          checked={settings[key]}
          toggle={() => update({ [key]: !settings[key] })}
        />
      ))}
    </>
  );
}

export function Settings({
  data,
  cards,
  save,
  close,
  audience,
}: {
  data: Draft;
  cards: Goal[];
  save: (g: Goal) => void;
  close: () => void;
  audience: (g: Goal) => string;
}) {
  const c = usePalette(),
    { reset } = usePreferences();
  const [screen, setScreen] = useState<'main' | 'privacy' | 'delete'>('main');
  const { commit } = useLocalProfile();
  const [draft, edit] = useState<Goal>();
  function back() {
    if (draft) edit(undefined);
    else if (screen !== 'main') setScreen('main');
    else close();
  }
  useEffect(() => {
    const listener = BackHandler.addEventListener('hardwareBackPress', () => {
      back();
      return true;
    });
    return () => listener.remove();
  });
  if (draft)
    return (
      <Page key="sharing" title="Visibility" back={back}>
        <Label kind="title">{draft.title}</Label>
        <Sharing data={data} goal={draft} save={edit} cards={cards} />
        <Button
          label="Save visibility"
          primary
          onPress={() => {
            save(draft);
            back();
          }}
        />
      </Page>
    );
  if (screen === 'privacy')
    return (
      <Page key="privacy" title="Privacy" back={back}>
        <View style={[ui.panel, { backgroundColor: c.surface }]}>
          <Label kind="heading">On this device</Label>
          <Label color={c.muted}>
            This preview saves your profile, photos, goals, check-ins and settings locally. Anyone using
            this browser or app on this device can see them.
          </Label>
          <Label color={c.muted}>
            Friends and groups are simulated. Choosing an audience doesn’t send your data to other
            people.
          </Label>
        </View>
        <View style={ui.tight}>
          <Label kind="heading">Goal visibility</Label>
          <Label color={c.muted}>
            New goals start private. Choose a goal to change who can see it and all its check-ins. Removing
            a group keeps points already earned.
          </Label>
        </View>
        {cards.map((g) => (
          <Pressable
            key={g.id}
            accessibilityLabel={'Visibility for ' + g.title}
            accessibilityRole="button"
            style={[ui.panel, { backgroundColor: c.surface }]}
            onPress={() => edit(g)}
          >
            <Label kind="heading">{g.title}</Label>
            <View style={ui.row}>
              <Icon name={privateGoal(g) ? 'lock' : 'people'} color={c.muted} n={18} />
              <View style={ui.fill}>
                <Label color={c.muted}>{audience(g)}</Label>
              </View>
              <Icon name="right" color={c.muted} n={18} />
            </View>
          </Pressable>
        ))}
        <Button label="Reset preview" onPress={() => setScreen('delete')} />
      </Page>
    );
  if (screen === 'delete')
    return (
      <Page key="delete" title="Reset preview" back={back}>
        <Label kind="title">Reset this preview?</Label>
        <Label>
          This permanently removes your saved profile, photos, goals and check-ins from this device. The
          sample data and default settings will return.
        </Label>
        <Button label="Cancel" onPress={back} />
        <Button label="Delete saved data" primary onPress={() => commit(null, reset)} />
      </Page>
    );
  return (
    <Page key="main" title="Settings" back={back}>
      <Look />
      <View style={[ui.panel, { backgroundColor: c.surface }]}>
        <Label kind="heading">Notifications</Label>
        <Label kind="label" color={c.muted}>
          Preview only. No alerts will be sent.
        </Label>
        <NoticeToggles />
      </View>
      <Button label="Privacy" icon="lock" onPress={() => setScreen('privacy')} />
      <Button label="Reset preview" onPress={() => setScreen('delete')} />
    </Page>
  );
}
