import { type ComponentRef, type ReactNode, type Ref, useContext, useEffect } from 'react';
import Animated, {
  FadeIn,
  ReduceMotion,
  useSharedValue,
  useAnimatedStyle,
  withTiming,
  withSequence,
} from 'react-native-reanimated';
import {
  type TextStyle,
  Pressable as NativePressable,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
  Text,
  StyleSheet,
  View,
  TextInput,
  type TextInputProps,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  useWindowDimensions,
} from 'react-native';
import { useType } from './fonts';
import { photo, usePalette, space as s, size, radius } from './theme';
import { Icon, OnPhoto, type SymbolName } from './Artwork';

// A dark outline for text on a photo. Browsers can layer shadows, which keeps small text crisp.
const textEdge: TextStyle =
  Platform.OS === 'web'
    ? ({ textShadow: `0 0 1px ${photo.edge}, 0 0 2px ${photo.edge}, 0 0 3px ${photo.edge}, 0 1px 8px ${photo.edge}` } as TextStyle)
    : { textShadowColor: photo.edge, textShadowOffset: { width: 0, height: 0 }, textShadowRadius: 3 };

const AnimatedPress = Animated.createAnimatedComponent(NativePressable);
export const fadeIn = () => FadeIn.duration(210).reduceMotion(ReduceMotion.Never);

// Drive feedback independently of state changes, including very short taps.
export function Pressable({
  style,
  onPress,
  onPressIn,
  onPressOut,
  ...props
}: Omit<PressableProps, 'style' | 'children'> & { style?: StyleProp<ViewStyle>; children?: ReactNode }) {
  const flat = StyleSheet.flatten(style) ?? {};
  const opacity = typeof flat.opacity === 'number' ? flat.opacity : 1;
  const bg = typeof flat.backgroundColor === 'string' ? flat.backgroundColor : 'transparent';
  const edge = typeof flat.borderColor === 'string' ? flat.borderColor : 'transparent';
  const pulse = useSharedValue(1);
  const fill = useSharedValue(bg);
  const border = useSharedValue(edge);
  useEffect(() => {
    border.value = withTiming(edge, { duration: 190, reduceMotion: ReduceMotion.Never });
  }, [edge, border]);
  useEffect(() => {
    fill.value = withTiming(bg, { duration: 190, reduceMotion: ReduceMotion.Never });
  }, [bg, fill]);
  const feedback = useAnimatedStyle(() => ({
    opacity: opacity * pulse.value,
    backgroundColor: fill.value,
    borderColor: border.value,
  }));
  return (
    <AnimatedPress
      {...props}
      style={[style, feedback]}
      onPressIn={(e) => {
        pulse.value = withTiming(0.7, { duration: 95, reduceMotion: ReduceMotion.Never });
        onPressIn?.(e);
      }}
      onPressOut={(e) => {
        pulse.value = withTiming(1, { duration: 175, reduceMotion: ReduceMotion.Never });
        onPressOut?.(e);
      }}
      onPress={(e) => {
        pulse.value = withSequence(withTiming(0.76, { duration: 60 }), withTiming(1, { duration: 160 }));
        onPress?.(e);
      }}
    />
  );
}

export function TabTitle({ children }: { children: string }) {
  const { width, fontScale } = useWindowDimensions();
  const compact = width < 380 || width / fontScale < 310;
  return <Label kind={compact ? 'title' : 'display'}>{children}</Label>;
}

export function Label({
  children,
  color,
  kind = 'body',
  lines,
  center,
}: {
  children: ReactNode;
  color?: string;
  kind?: keyof typeof size;
  lines?: number;
  center?: boolean;
}) {
  const c = usePalette(),
    f = useType();
  const edged = useContext(OnPhoto);
  const serif = kind !== 'body' && kind !== 'label';
  return (
    <Text
      numberOfLines={lines}
      style={[
        {
          fontFamily: serif ? f.serif : f.sans,
          color: color ?? c.text,
          fontSize: size[kind],
          fontVariant: serif ? undefined : ['tabular-nums'],
          lineHeight: Math.ceil(size[kind] * 1.28),
          flexShrink: 1,
          textAlign: center ? 'center' : undefined,
        },
        edged && textEdge,
      ]}
    >
      {children}
    </Text>
  );
}

export function Button({
  label,
  icon,
  onPress,
  primary,
  disabled,
  selected,
  compact,
}: {
  label: string;
  icon?: SymbolName;
  onPress: () => void;
  primary?: boolean;
  disabled?: boolean;
  selected?: boolean;
  compact?: boolean;
}) {
  const c = usePalette();
  const ink = primary ? c.bg : c.text;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected, disabled }}
      onPress={onPress}
      disabled={disabled}
      style={[
        ui.button,
        {
          opacity: disabled ? 0.44 : 1,
          paddingHorizontal: compact ? 0 : s.lg,
          backgroundColor: primary ? c.text : c.raised,
        },
      ]}
    >
      {icon && <Icon name={icon} color={ink} n={20} />}
      {!compact && <Label color={ink}>{label}</Label>}
    </Pressable>
  );
}

export function Field({
  label,
  value,
  set,
  placeholder,
  max = 140,
  multi = true,
  input,
}: {
  label: string;
  value: string;
  set: (v: string) => void;
  placeholder: string;
  max?: number;
  multi?: boolean;
  input?: TextInputProps & { ref?: Ref<ComponentRef<typeof TextInput>> };
}) {
  const c = usePalette(),
    f = useType();
  return (
    <View style={ui.tight}>
      <Label>{label}</Label>
      <TextInput
        {...input}
        value={value}
        onChangeText={set}
        accessibilityLabel={label}
        multiline={multi}
        maxLength={max}
        placeholder={placeholder}
        placeholderTextColor={c.muted}
        style={{
          color: c.text,
          fontFamily: f.sans,
          fontSize: size.body,
          padding: s.lg,
          borderRadius: radius.input,
          backgroundColor: c.raised,
          minHeight: multi ? 88 : 48,
          textAlignVertical: multi ? 'top' : 'center',
        }}
      />
    </View>
  );
}

export function Page({
  title,
  back,
  action,
  controls,
  scrollKey,
  children,
}: {
  title: string;
  back: () => void;
  action?: ReactNode;
  controls?: ReactNode;
  scrollKey?: string;
  children: ReactNode;
}) {
  const c = usePalette();
  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={[ui.fill, { backgroundColor: c.bg }]}
    >
      <View style={[ui.row, ui.header]}>
        <Button compact icon="back" label="Back" onPress={back} />
        <View style={ui.fill}>
          <Label kind="heading">{title}</Label>
        </View>
        {action}
      </View>
      {controls && <View style={{ paddingHorizontal: s.side, paddingBottom: s.sm }}>{controls}</View>}
      <Animated.ScrollView
        entering={fadeIn()}
        key={scrollKey}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets={false}
        contentContainerStyle={ui.content}
      >
        {children}
      </Animated.ScrollView>
    </KeyboardAvoidingView>
  );
}
export const ui = StyleSheet.create({
  fill: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: s.sm },
  wrap: { flexDirection: 'row', alignItems: 'center', gap: s.sm, flexWrap: 'wrap' },
  tight: { gap: s.sm },
  block: { gap: s.lg },
  header: { paddingHorizontal: s.side, paddingVertical: s.md },
  content: { paddingHorizontal: s.side, paddingTop: s.md, paddingBottom: s.wide, gap: s.xl },
  button: {
    minHeight: 44,
    minWidth: 44,
    borderRadius: radius.pill,
    paddingVertical: s.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: s.sm,
  },
  panel: { padding: s.lg, gap: s.md, borderRadius: radius.card },
  picture: { height: 210, borderRadius: radius.card, overflow: 'hidden' },
});
