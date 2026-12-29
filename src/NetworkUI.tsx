import { Pressable } from './ui';
import { createContext, useContext, type ReactNode } from 'react';
import type { Reaction } from './rules';
import { Image, View } from 'react-native';
import type { Draft } from './data';
import { usePalette, radius, space as s } from './theme';
import { Button, Label, ui } from './ui';
import { Artwork } from './Artwork';

export const Social = createContext<{
  notifications: () => void;
  unread: boolean;
  profile: (name: string) => void;
  reactions: Record<string, Reaction | undefined>;
  react: (key: string, r?: Reaction) => void;
}>({ profile: () => {}, react: () => {}, reactions: {}, notifications: () => {}, unread: false });

export function Bell() {
  const c = usePalette();
  const { notifications, unread } = useContext(Social);
  return (
    <View>
      <Button
        label={unread ? 'Notifications, unread' : 'Notifications'}
        compact
        icon="bell"
        onPress={notifications}
      />
      {unread && (
        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            right: 4,
            top: 3,
            backgroundColor: c.ember,
            borderColor: c.raised,
            borderWidth: 2,
            width: 12,
            height: 12,
            borderRadius: 6,
          }}
        />
      )}
    </View>
  );
}

export function Person({
  name,
  children,
  wide = false,
}: {
  name: string;
  children: ReactNode;
  wide?: boolean;
}) {
  const { profile } = useContext(Social);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={name === 'me' ? 'My profile' : 'View ' + name + ' profile'}
      onPress={() => profile(name)}
      style={[ui.row, { minHeight: 44, minWidth: 44 }, wide && ui.fill]}
    >
      {children}
    </Pressable>
  );
}

export function Avatar({ data, name, n = 44 }: { data: Draft; name: string; n?: number }) {
  const i = data.portraits[name];
  const tile = n + 2;
  return (
    <View style={{ width: n, height: n, borderRadius: n / 2, overflow: 'hidden' }}>
      {name === 'me' && data.avatar ? (
        <Artwork picture={data.avatar} />
      ) : (
        <Image
          source={require('../assets/portraits.png')}
          style={{
            width: tile * 3,
            height: tile * 3,
            left: -1 - (i % 3) * tile,
            top: -1 - Math.floor(i / 3) * tile,
          }}
        />
      )}
    </View>
  );
}

export function NewTag() {
  const c = usePalette();
  return (
    <View
      style={{
        backgroundColor: c.text,
        borderRadius: radius.pill,
        paddingHorizontal: s.md,
        paddingVertical: s.xs,
        flexShrink: 0,
      }}
    >
      <Label kind="label" color={c.bg}>
        New
      </Label>
    </View>
  );
}
export function Switcher({
  options,
  value,
  select,
}: {
  options: string[];
  value: string;
  select: (name: string) => void;
}) {
  const c = usePalette();
  return (
    <View
      style={{
        flexDirection: 'row',
        borderRadius: radius.pill,
        backgroundColor: c.raised,
        padding: s.xs,
      }}
    >
      {options.map((option) => (
        <Pressable
          key={option}
          accessibilityRole="button"
          accessibilityState={{ selected: option === value }}
          onPress={() => select(option)}
          style={[
            ui.button,
            {
              flexGrow: 1,
              flexShrink: 1,
              paddingHorizontal: s.sm,
              backgroundColor: value === option ? c.surface : c.raised,
            },
          ]}
        >
          <Label color={value === option ? c.text : c.muted}>{option}</Label>
        </Pressable>
      ))}
    </View>
  );
}
