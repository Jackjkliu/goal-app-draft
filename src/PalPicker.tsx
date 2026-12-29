import { Pressable } from './ui';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ScrollView, View, useWindowDimensions } from 'react-native';
import Animated, {
  FadeIn,
  FadeInDown,
  useReducedMotion,
  useSharedValue,
  useAnimatedStyle,
  withTiming,
  withDelay,
  ReduceMotion,
} from 'react-native-reanimated';
import { usePalette, size, space as s, radius } from './theme';
import { useType } from './fonts';
import { Button, Label, Page } from './ui';

type Choice = { id: string; name: string };

function Portrait({ active, children }: { active: boolean; children: ReactNode }) {
  const alpha = useSharedValue(active ? 1 : 0);
  useEffect(() => {
    // The outgoing portrait stays underneath until the next one is opaque.
    alpha.value = active
      ? withTiming(1, { duration: 210, reduceMotion: ReduceMotion.Never })
      : withDelay(210, withTiming(0, { duration: 0 }), ReduceMotion.Never);
  }, [active, alpha]);
  const style = useAnimatedStyle(() => ({ opacity: alpha.value }));
  return (
    <Animated.View style={[{ position: 'absolute', zIndex: active ? 1 : 0 }, style]}>
      {children}
    </Animated.View>
  );
}

function RollingName({ name }: { name: string }) {
  const c = usePalette(),
    fonts = useType(),
    reduced = useReducedMotion();
  return (
    <View accessible accessibilityLabel={name} style={{ flexDirection: 'row', overflow: 'hidden' }}>
      {Array.from(name).map((letter, i) => (
        <Animated.Text
          key={i}
          entering={
            reduced
              ? FadeIn.duration(180)
              : FadeInDown.duration(200)
                  .delay(Math.abs(i - (name.length - 1) / 2) * 28)
                  .withInitialValues({ transform: [{ translateY: 24 }] })
          }
          style={{ fontFamily: fonts.serif, fontSize: size.title, color: c.text }}
        >
          {letter === ' ' ? '\u00a0' : letter}
        </Animated.Text>
      ))}
    </View>
  );
}

export function PalPicker({
  choices,
  face,
  add,
  back,
  hint = 'Pick a friend, then choose which goals to share with them in Goals. Your streak grows when you both check in.',
  done = 'Pal added',
  notice,
}: {
  choices: Choice[];
  face: (choice: Choice, n: number) => ReactNode;
  add: (id: string) => void;
  back: () => void;
  hint?: string;
  done?: string;
  notice?: ReactNode;
}) {
  const [index, setIndex] = useState(0);
  const { id, name } = choices[index];
  const wheel = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const row = Math.ceil(Math.max(56, 46 * useWindowDimensions().fontScale));
  const scrollProgress = useSharedValue(0);
  const thumb = Math.max(28, (row * 3) / choices.length);
  const thumbStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: scrollProgress.value * (row * 3 - thumb) }],
  }));
  const reduced = useReducedMotion(),
    c = usePalette();
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [confirmed, confirm] = useState<string>();
  const opacity = useSharedValue(1);
  const transition = useAnimatedStyle(() => ({ opacity: opacity.value }));
  const onAdd = useRef(add);
  onAdd.current = add;
  useEffect(() => {
    if (!confirmed) return;
    opacity.value = withDelay(
      260,
      withTiming(0, { duration: 190, reduceMotion: ReduceMotion.Never }),
      ReduceMotion.Never,
    );
    const complete = setTimeout(() => onAdd.current(confirmed), 450);
    return () => clearTimeout(complete);
  }, [confirmed, opacity]);
  useEffect(() => () => clearTimeout(timer.current), []);
  function jump(i: number) {
    clearTimeout(timer.current);
    setIndex(i);
    wheel.current?.scrollTo({ y: row * i, animated: !reduced });
  }
  return (
    <Animated.View pointerEvents={confirmed ? 'none' : 'auto'} style={[{ flex: 1 }, transition]}>
      <Page title="Choose a pal" back={back}>
        <View style={{ alignItems: 'center', gap: s.lg }}>
          <View style={{ width: 136, height: 136 }}>
            {choices.map((friend) => (
              <Portrait key={friend.id} active={id === friend.id}>
                {face(friend, 136)}
              </Portrait>
            ))}
          </View>
          <View style={{ height: row * 3, width: '100%' }}>
            <View
              pointerEvents="none"
              style={{
                position: 'absolute',
                left: 0,
                right: choices.length > 1 ? s.lg : 0,
                top: row,
                height: row,
                backgroundColor: c.surface,
                borderRadius: radius.pill,
              }}
            />
            <ScrollView
              ref={wheel}
              nestedScrollEnabled
              style={{ marginRight: choices.length > 1 ? s.lg : 0 }}
              showsVerticalScrollIndicator={false}
              snapToInterval={row}
              decelerationRate="fast"
              scrollEventThrottle={16}
              contentContainerStyle={{ paddingVertical: row }}
              onScroll={(e) => {
                const y = e.nativeEvent.contentOffset.y;
                scrollProgress.value = Math.min(
                  1,
                  Math.max(0, y / (row * Math.max(1, choices.length - 1))),
                );
                const next = Math.min(choices.length - 1, Math.max(0, Math.round(y / row)));
                setIndex(next);
                clearTimeout(timer.current);
                if (Math.abs(y - next * row) > 1) timer.current = setTimeout(() => jump(next), 150);
              }}
            >
              {choices.map((friend, i) => (
                <Pressable
                  key={friend.id}
                  accessibilityRole="button"
                  accessibilityLabel={friend.name}
                  accessibilityState={{ selected: i === index }}
                  onPress={() => jump(i)}
                  style={{ height: row, alignItems: 'center', justifyContent: 'center' }}
                >
                  {i === index ? (
                    <RollingName name={friend.name} />
                  ) : (
                    <Label color={c.muted} kind="heading">
                      {friend.name}
                    </Label>
                  )}
                </Pressable>
              ))}
            </ScrollView>
            {choices.length > 1 && (
              <View
                pointerEvents="none"
                style={{
                  position: 'absolute',
                  right: 2,
                  width: 5,
                  top: 0,
                  bottom: 0,
                  borderRadius: radius.pill,
                  backgroundColor: c.raised,
                }}
              >
                <Animated.View
                  style={[
                    { height: thumb, width: 5, backgroundColor: c.muted, borderRadius: radius.pill },
                    thumbStyle,
                  ]}
                />
              </View>
            )}
          </View>
        </View>
        <Label color={c.muted}>
          {hint}
        </Label>
        {notice}
        <Button
          primary
          icon={confirmed ? 'check' : undefined}
          label={confirmed ? done : 'Add ' + name.split(' ')[0] + ' as a pal'}
          onPress={() => confirm(id)}
        />
      </Page>
    </Animated.View>
  );
}
