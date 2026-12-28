import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Path, Circle } from 'react-native-svg';
import Animated, {
  Easing,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  ReduceMotion,
  type SharedValue,
} from 'react-native-reanimated';
import { starlight as gold, usePalette } from './theme';

const impact = 500,
  burst = 610;
export const duration = 1190;
type Clock = SharedValue<number>;
const clamp = (n: number) => {
  'worklet';
  return Math.max(0, Math.min(1, n));
};

// Each speck starts inside the star, flares outward, then floats up.
function Grain({ i, time }: { i: number; time: Clock }) {
  const c = usePalette();
  const angle = i * 2.39996;
  const reach = 24 + ((i * 37) % 68);
  const radius = 1 + (i % 7) * 0.34;
  const shape = useAnimatedStyle(() => {
    const t = clamp((time.value - burst - (i % 9) * 6) / 530);
    const speed = 1 - Math.pow(1 - t, 4);
    const distance = 8 + reach * speed;
    return {
      opacity: clamp(t * 12) * Math.pow(1 - t, 1.2),
      transform: [
        { translateX: Math.cos(angle) * distance + Math.sin(t * 4 + i) * 10 * t },
        { translateY: Math.sin(angle) * distance * 0.82 - 65 * t * t },
        { scale: 1.2 - 0.65 * t },
      ],
    };
  });
  return (
    <Animated.View
      style={[
        styles.grain,
        {
          width: radius,
          height: radius,
          backgroundColor: i % 3 === 0 ? c.gold : i % 2 ? gold.shadow : gold.face,
        },
        shape,
      ]}
    />
  );
}

function Spark({ time, delay = 0 }: { time: Clock; delay?: number }) {
  const motion = useAnimatedStyle(() => {
    const ms = time.value - delay;
    const t = clamp(ms / impact);
    const size = interpolate(
      ms,
      [0, 110, impact - 40, impact, impact + 55, burst, burst + 80],
      [0.06, 0.65, 1, 0.84, 1.08, 1.02, 0.08],
      'clamp',
    );
    return {
      opacity: clamp(ms / 110) * clamp((burst + 80 - ms) / 90) * (delay ? 0.28 : 1),
      transform: [
        { translateX: -118 * (1 - t) },
        {
          translateY:
            -44 * (1 - t) -
            52 * Math.sin(Math.PI * t) -
            9 * Math.sin(clamp((ms - impact) / 110) * Math.PI),
        },
        { rotate: (t - 1) * 2.6 + 'rad' },
        { scale: size * (delay ? 0.34 : 1) },
      ],
    };
  });
  return (
    <Animated.View style={[styles.star, motion]}>
      <Svg width={56} height={56} viewBox="0 0 56 56">
        <Path
          d="M28 2 Q30 2 33 15 Q34 20 40 22 L53 26 Q56 28 53 30 L40 34 Q34 36 33 41 Q30 54 28 54 Q26 54 23 41 Q22 36 16 34 L3 30 Q0 28 3 26 L16 22 Q22 20 23 15 Q26 2 28 2Z"
          fill={gold.face}
          stroke={gold.rim}
          strokeWidth={1.2}
        />
        <Path d="M28 5 L28 28 5 28 21 23Z" fill={gold.glint} />
        <Path d="M28 51 L28 28 51 28 35 33Z" fill={gold.shadow} />
        <Circle cx={28} cy={28} r={3} fill={gold.glint} />
      </Svg>
    </Animated.View>
  );
}
export function NudgeStar({ reduced }: { reduced: boolean }) {
  const time = useSharedValue(0);
  useEffect(() => {
    time.value = withTiming(duration, {
      duration: reduced ? 540 : duration,
      easing: Easing.linear,
      reduceMotion: ReduceMotion.Never,
    });
  }, [time, reduced]);
  const flash = useAnimatedStyle(() => ({ opacity: Math.sin(Math.PI * clamp(time.value / duration)) }));
  const ring = useAnimatedStyle(() => {
    const t = clamp((time.value - burst) / 310);
    return { opacity: 0.75 * Math.sin(Math.PI * t), transform: [{ scale: 0.16 + t }] };
  });
  return (
    <View pointerEvents="none" style={styles.origin}>
      {reduced ? (
        <Animated.View style={[styles.star, flash]}>
          <Svg width={56} height={56}>
            <Path
              d="M28 3L34 22L53 28L34 34L28 53L22 34L3 28L22 22Z"
              fill={gold.face}
              stroke={gold.rim}
            />
          </Svg>
        </Animated.View>
      ) : (
        <>
          <Spark time={time} delay={82} />
          <Spark time={time} delay={42} />
          <Spark time={time} />
          <Animated.View style={[styles.ring, ring]} />
          {Array.from({ length: 76 }, (_, i) => (
            <Grain time={time} key={i} i={i} />
          ))}
        </>
      )}
    </View>
  );
}
const styles = StyleSheet.create({
  origin: { position: 'absolute', right: '23%', top: 0, zIndex: 4 },
  star: { position: 'absolute', left: -28, top: -28 },
  grain: { position: 'absolute', borderRadius: 4 },
  ring: {
    position: 'absolute',
    left: -46,
    top: -46,
    width: 92,
    height: 92,
    borderRadius: 46,
    borderWidth: 1,
    borderColor: gold.face,
  },
});
