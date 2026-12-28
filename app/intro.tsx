import { useEffect, useState } from 'react';
import {
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Animated, {
  Easing,
  FadeIn,
  withDelay,
  FadeOut,
  ReduceMotion,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useAppFonts } from '../src/fonts';
import { size, space, radius, usePalette } from '../src/theme';
import { Ink, useInkFont } from '../src/Ink';
import { Goals } from '../src/Goals';
import { useLocalProfile } from '../src/LocalProfile';
import { Pressable } from '../src/ui';
import { limit, writeTime } from '../src/lines';

const intro = 'Big goals are easier to keep when someone is in it with you.';
const question = "What's your biggest goal that you want to achieve? Be specific.";
const words = intro.split(' ');
type Phase = 'intro' | 'leaving' | 'ask' | 'write' | 'end';

// Keep all words in normal flow, including during the fade to the question.
function IntroWord({
  word,
  index,
  serif,
  color,
  reduced,
}: {
  word: string;
  index: number;
  serif: string;
  color: string;
  reduced: boolean;
}) {
  const progress = useSharedValue(0);
  useEffect(() => {
    progress.value = withDelay(
      index * 120,
      withTiming(1, { duration: 350, reduceMotion: ReduceMotion.Never }),
      ReduceMotion.Never,
    );
  }, [index, progress]);
  const motion = useAnimatedStyle(() => ({
    opacity: progress.value,
    transform: [{ translateX: reduced ? 0 : (1 - progress.value) * 12 }],
  }));
  return (
    <View style={{ marginRight: space.sm }}>
      <Animated.Text
        style={[{ fontFamily: serif, color, fontSize: size.display, lineHeight: 54 }, motion]}
      >
        {word}
      </Animated.Text>
    </View>
  );
}

export default function Intro() {
  const { saved } = useLocalProfile();
  const [returning] = useState(!!saved);
  const c = usePalette();
  if (returning)
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: c.bg }}>
        <Goals />
      </SafeAreaView>
    );
  return <FirstGoal />;
}

function FirstGoal() {
  const c = usePalette();
  const fonts = useAppFonts();
  const reduced = useReducedMotion();
  const { fontScale } = useWindowDimensions();
  const [phase, setPhase] = useState<Phase>('intro');
  const [value, setValue] = useState('');
  const [box, setBox] = useState({ width: 0, height: 0 });
  const goal = value.trim().replace(/\s+/g, ' ');
  const clock = useSharedValue(0);
  const introOpacity = useSharedValue(1);
  const introStyle = useAnimatedStyle(() => ({ opacity: introOpacity.value }));
  const duration = writeTime(goal.length);
  const font = useInkFont(goal, fonts.loaded);
  const fade = reduced || !font;
  const [finished, setFinished] = useState(false);
  const body = { fontFamily: fonts.sans, fontSize: size.body, color: c.text };
  const title = { fontFamily: fonts.serif, fontSize: size.display, color: c.text };
  const written = useAnimatedStyle(() => ({
    opacity: Math.max(0, Math.min(1, clock.value / 250, (duration + 1100 - clock.value) / 400)),
  }));

  useEffect(() => {
    if (!fonts.loaded || phase !== 'intro') return;
    const timer = setTimeout(() => setPhase('leaving'), (words.length - 1) * 120 + 350 + 1000);
    return () => clearTimeout(timer);
  }, [phase, fonts.loaded]);

  useEffect(() => {
    if (phase !== 'leaving') return;
    introOpacity.value = withTiming(0, { duration: 300, reduceMotion: ReduceMotion.Never });
    const timer = setTimeout(() => setPhase('ask'), 300);
    return () => clearTimeout(timer);
  }, [phase, introOpacity]);

  useEffect(() => {
    if (phase !== 'write') return;
    clock.value = -300;
    clock.value = withTiming(duration + 1900, {
      duration: duration + 2200,
      easing: Easing.linear,
      reduceMotion: ReduceMotion.Never,
    });
    const timer = setTimeout(() => setPhase('end'), duration + 1700);
    return () => clearTimeout(timer);
  }, [phase, clock, duration]);

  useEffect(() => {
    if (phase !== 'end') return;
    const timer = setTimeout(() => setFinished(true), 550);
    return () => clearTimeout(timer);
  }, [phase]);

  function submit() {
    if (!goal) return;
    Keyboard.dismiss();
    setPhase('write');
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: c.bg }}>
      <View
        style={{ flex: 1 }}
        onLayout={(event) => {
          const { width, height } = event.nativeEvent.layout;
          setBox({ width, height });
        }}
      >
        {fonts.loaded && (phase === 'intro' || phase === 'leaving') && (
          <Animated.View key="intro" style={[styles.fill, introStyle]}>
            <Pressable
              style={styles.page}
              onPress={() => setPhase('leaving')}
              accessibilityRole="button"
              accessibilityLabel={intro}
              accessibilityHint="Skip introduction"
            >
              <View style={styles.words}>
                {words.map((word, i) => (
                  <IntroWord
                    key={i}
                    word={word}
                    index={i}
                    serif={fonts.serif}
                    color={c.text}
                    reduced={reduced}
                  />
                ))}
              </View>
            </Pressable>
          </Animated.View>
        )}
        {phase === 'ask' && (
          <Animated.View
            key="ask"
            style={styles.fill}
            entering={FadeIn.duration(300).reduceMotion(ReduceMotion.Never)}
            exiting={FadeOut.duration(300).reduceMotion(ReduceMotion.Never)}
          >
            <KeyboardAvoidingView
              style={{ flex: 1 }}
              behavior={Platform.OS === 'ios' ? 'padding' : undefined}
            >
              <ScrollView
                keyboardShouldPersistTaps="handled"
                keyboardDismissMode="on-drag"
                contentContainerStyle={styles.page}
              >
                <View style={styles.column}>
                  <Text accessibilityRole="header" style={[title, { fontSize: size.title }]}>
                    {question}
                  </Text>
                  <View style={[styles.field, { backgroundColor: c.raised }]}>
                    <TextInput
                      multiline
                      maxLength={limit}
                      value={value}
                      onChangeText={setValue}
                      placeholder="My goal is…"
                      placeholderTextColor={c.muted}
                      selectionColor={c.muted}
                      accessibilityLabel="My biggest goal"
                      submitBehavior="submit"
                      returnKeyType="done"
                      onSubmitEditing={submit}
                      style={[styles.input, body]}
                    />
                    <View style={styles.row}>
                      <Text style={[body, styles.count, { color: c.muted }]}>
                        {value.length} / {limit}
                      </Text>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="Submit goal"
                        disabled={!goal}
                        onPress={submit}
                        style={[styles.send, { backgroundColor: c.text, opacity: goal ? 1 : 0.35 }]}
                      >
                        <View style={[styles.shaft, { backgroundColor: c.bg }]} />
                        <View style={[styles.tip, { borderColor: c.bg }]} />
                      </Pressable>
                    </View>
                  </View>
                </View>
              </ScrollView>
            </KeyboardAvoidingView>
          </Animated.View>
        )}
        {!finished && (phase === 'write' || phase === 'end') && (
          <View pointerEvents="none" style={styles.fill} accessibilityElementsHidden={phase === 'end'}>
            {fade || !font ? (
              <Animated.View style={[styles.page, written]}>
                <Text
                  adjustsFontSizeToFit
                  style={[
                    title,
                    {
                      fontSize: size.title,
                      textAlign: 'center',
                      fontFamily: fonts.script ?? fonts.serif,
                    },
                  ]}
                >
                  {goal}
                </Text>
              </Animated.View>
            ) : (
              <Ink
                {...box}
                scale={fontScale}
                goal={goal}
                font={font}
                duration={duration}
                color={c.text}
                clock={clock}
              />
            )}
          </View>
        )}
        {phase === 'end' && (
          <Animated.View
            entering={FadeIn.duration(500).reduceMotion(ReduceMotion.Never)}
            style={[styles.fill, { backgroundColor: c.bg }]}
          >
            <Goals initial={goal} />
          </Animated.View>
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  fill: { ...StyleSheet.absoluteFill },
  page: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: space.side,
    paddingVertical: space.xl,
  },
  column: { width: '100%', maxWidth: 480, alignSelf: 'center', gap: space.xl },
  words: { flexDirection: 'row', flexWrap: 'wrap', alignSelf: 'center', width: '100%', maxWidth: 480 },
  field: { borderRadius: radius.input, padding: space.md, gap: space.sm },
  input: { textAlignVertical: 'top', padding: space.xs, minHeight: 76, maxHeight: 154 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  count: { fontSize: size.label, fontVariant: ['tabular-nums'], marginLeft: space.xs },
  send: {
    width: 44,
    height: 44,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  shaft: { width: 18, height: 2 },
  tip: {
    position: 'absolute',
    left: 18,
    width: 12,
    height: 12,
    borderTopWidth: 2,
    borderRightWidth: 2,
    transform: [{ rotate: '45deg' }],
  },
});
