import { useEffect, useRef, useState, type ReactNode } from 'react';
import { View } from 'react-native';
import Animated, { ReduceMotion, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

const fade = { duration: 210, reduceMotion: ReduceMotion.Never };

// Something that opens and closes in place. It fades while the space for it grows or shrinks.
export function Reveal({ on, children }: { on: boolean; children: ReactNode }) {
  const [here, setHere] = useState(on);
  if (on && !here) setHere(true);
  // Already open when the page is, so only later changes move.
  const first = useRef(true);
  useEffect(() => {
    first.current = false;
  }, []);
  return here ? (
    <Moving on={on} from={first.current ? 1 : 0} gone={() => setHere(false)}>
      {children}
    </Moving>
  ) : null;
}

function Moving({ on, from, gone, children }: { on: boolean; from: number; gone: () => void; children: ReactNode }) {
  const [still, setStill] = useState(from === 1);
  // What it showed last, so it doesn't change while it fades away.
  const last = useRef(children);
  if (on) last.current = children;
  const leave = useRef(gone);
  leave.current = gone;
  const [size, setSize] = useState(0);
  const tall = useSharedValue(from);
  const shown = useSharedValue(from);
  const measured = size > 0;
  useEffect(() => {
    // It can only grow smoothly once its height is known.
    if (!measured) return;
    shown.value = withTiming(on ? 1 : 0, fade);
    tall.value = withTiming(on ? 1 : 0, { duration: 210 });
    const done = setTimeout(() => (on ? setStill(true) : leave.current()), 240);
    return () => {
      clearTimeout(done);
      setStill(false);
    };
  }, [on, measured, shown, tall]);
  const style = useAnimatedStyle(() => ({ opacity: shown.value, height: size * tall.value }), [size]);
  return (
    <Animated.View
      pointerEvents={on ? 'auto' : 'none'}
      aria-hidden={!on}
      style={[{ overflow: still ? 'visible' : 'hidden' }, style]}
    >
      <View onLayout={(e) => setSize(e.nativeEvent.layout.height)}>{last.current}</View>
    </Animated.View>
  );
}

// Fades a list out, changes its order, and fades it back in.
export function useReorder<T extends { id: string }>(items: T[]) {
  const order = items.map((item) => item.id).join(' ');
  const [shown, setShown] = useState(order);
  const alpha = useSharedValue(1);
  useEffect(() => {
    if (order === shown) {
      alpha.value = withTiming(1, fade);
      return;
    }
    alpha.value = withTiming(0, { ...fade, duration: 150 });
    const swap = setTimeout(() => setShown(order), 160);
    return () => clearTimeout(swap);
  }, [order, shown, alpha]);
  const style = useAnimatedStyle(() => ({ opacity: alpha.value }));
  const place = new Map(shown.split(' ').map((id, i) => [id, i]));
  const at = (item: T) => place.get(item.id) ?? place.size;
  return { items: [...items].sort((a, b) => at(a) - at(b)), style };
}
