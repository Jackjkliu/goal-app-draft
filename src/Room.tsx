import type { ReactNode } from 'react';
import { View } from 'react-native';
import Animated from 'react-native-reanimated';
import Svg, { Circle, ClipPath, Defs, Ellipse, G, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { roomText, stageNames, type Kind, type Plant, type Stage } from './roomRules';
import { cardColor, furniture, inkOn, plants as green, radius, skies, space as s, usePalette, usePreferences, walls, type Wall } from './theme';
import { Label, Pressable, fadeIn, ui } from './ui';

const across = 3;

export const wallOf = (wall: Wall) => walls[wall] ?? walls.linen;

const skyAt = (hour: number) =>
  hour < 6 || hour >= 20 ? skies.night : hour < 10 ? skies.morning : hour < 17 ? skies.day : skies.evening;

// A leaf from the top of the pot, leaning by an angle from straight up.
function Leaf({ lean, long, color }: { lean: number; long: number; color: string }) {
  const wide = long * 0.24;
  return (
    <Path
      d={`M0 0 Q${-wide} ${-long * 0.55} 0 ${-long} Q${wide} ${-long * 0.55} 0 0Z`}
      fill={color}
      transform={`rotate(${lean})`}
    />
  );
}
function Flower({ x, y }: { x: number; y: number }) {
  return (
    <G transform={`translate(${x} ${y})`}>
      {[0, 72, 144, 216, 288].map((turn) => (
        <Ellipse key={turn} cx={0} cy={-4} rx={2.8} ry={4} fill={green.petal} transform={`rotate(${turn})`} />
      ))}
      <Circle r={2.3} fill={green.heart} />
    </G>
  );
}

// Each is drawn up from 0, 0 at the top of the pot. The first two stages look alike for all.
const drawings: Record<Kind, (stage: 2 | 3 | 4) => ReactNode> = {
  leafy: (stage) => {
    const count = { 2: 5, 3: 7, 4: 9 }[stage];
    const long = { 2: 32, 3: 44, 4: 52 }[stage];
    return (
      <>
        {Array.from({ length: count }, (_, i) => {
          const lean = -68 + (136 * i) / (count - 1);
          return <Leaf key={i} lean={lean} long={long * (1 - Math.abs(lean) / 260)} color={i % 2 ? green.leaf : green.deep} />;
        })}
        {stage === 4 && (
          <>
            <Flower x={-15} y={-37} />
            <Flower x={4} y={-49} />
            <Flower x={20} y={-32} />
          </>
        )}
      </>
    );
  },
  round: (stage) => {
    const tall = { 2: 18, 3: 26, 4: 30 }[stage];
    const r = { 2: 11, 3: 16, 4: 20 }[stage];
    return (
      <>
        <Path d={`M0 0V${-tall}`} stroke={green.stem} strokeWidth={3.5} strokeLinecap="round" />
        <Circle cx={-r * 0.45} cy={-tall - r * 0.45} r={r * 0.78} fill={green.deep} />
        <Circle cx={r * 0.45} cy={-tall - r * 0.45} r={r * 0.78} fill={green.deep} />
        <Circle cx={0} cy={-tall - r * 0.8} r={r * 0.85} fill={green.leaf} />
        {stage === 4 && (
          <>
            <Flower x={-13} y={-39} />
            <Flower x={12} y={-38} />
            <Flower x={1} y={-53} />
          </>
        )}
      </>
    );
  },
  cactus: (stage) => {
    const tall = { 2: 24, 3: 40, 4: 47 }[stage];
    const arm = { stroke: green.leaf, strokeWidth: 8, strokeLinecap: 'round', strokeLinejoin: 'round', fill: 'none' } as const;
    return (
      <>
        {stage > 2 && <Path d="M0 -14H16V-28" {...arm} />}
        {stage > 3 && <Path d="M0 -20H-16V-35" {...arm} />}
        <Rect x={-8.5} y={-tall} width={17} height={tall} rx={8.5} fill={green.leaf} />
        <Path d={`M-3 -3V${8 - tall}M3 -3V${8 - tall}`} stroke={green.deep} strokeWidth={1.4} strokeLinecap="round" />
        {stage === 4 && (
          <>
            <Flower x={0} y={-tall - 1} />
            <Flower x={16} y={-34} />
          </>
        )}
      </>
    );
  },
};

function Pot({ plant: { color, kind, stage, tended } }: { plant: Plant }) {
  const pot = cardColor(color);
  return (
    // Kept at the bottom, so a pot still stands on its shelf when the screen is narrow.
    <Svg width="100%" height={92} viewBox="0 0 100 92" preserveAspectRatio="xMidYMax meet">
      <G transform="translate(50 63)">
        {stage === 1 && (
          <>
            <Path d="M0 0V-10" stroke={green.deep} strokeWidth={2.4} strokeLinecap="round" />
            <G transform="translate(0 -9)">
              <Leaf lean={-48} long={13} color={green.leaf} />
              <Leaf lean={48} long={13} color={green.deep} />
            </G>
          </>
        )}
        {stage > 1 && drawings[kind](stage as Exclude<Stage, 0 | 1>)}
      </G>
      {stage === 0 && <Ellipse cx={50} cy={63} rx={13} ry={4} fill={green.soil} />}
      <Path d="M33 68H67L63 92H37Z" fill={pot} />
      <Rect x={30} y={62} width={40} height={8} rx={2.5} fill={pot} />
      <Rect x={33} y={70} width={34} height={2} fill={furniture.dark.shade} />
      {tended && (
        <Path d="M44.5 80.5l4 4 7-8" stroke={inkOn(pot)} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" fill="none" />
      )}
    </Svg>
  );
}

function Wallpiece() {
  const c = usePalette();
  const wood = c.isDark ? furniture.dark : furniture.light;
  const hour = new Date().getHours();
  const sky = skyAt(hour);
  const lit = sky === skies.evening || sky === skies.night;
  return (
    <View aria-hidden style={{ width: '100%', aspectRatio: 350 / 132 }}>
      <Svg width="100%" height="100%" viewBox="0 0 350 132">
        <Defs>
          <LinearGradient id="room-sky" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={sky.top} />
            <Stop offset="1" stopColor={sky.low} />
          </LinearGradient>
          <ClipPath id="room-glass">
            <Rect x={32} y={22} width={118} height={92} rx={8} />
          </ClipPath>
        </Defs>
        <G clipPath="url(#room-glass)">
          <Rect x={32} y={22} width={118} height={92} fill="url(#room-sky)" />
          <Circle cx={122} cy={46} r={10} fill={sky.orb} />
          <Path d="M20 104Q60 74 100 98T170 88V130H20Z" fill={sky.hill} />
        </G>
        <Rect x={32} y={22} width={118} height={92} rx={8} fill="none" stroke={wood.frame} strokeWidth={6} />
        <Path d="M91 22V114M32 68H150" stroke={wood.frame} strokeWidth={4} />
        <Rect x={24} y={113} width={134} height={7} rx={3} fill={wood.frame} />
        {/* A hanging lamp that comes on in the evening. */}
        {lit && <Path d="M252 58L206 132H314L268 58Z" fill={skies.evening.orb} opacity={0.16} />}
        <Path d="M260 0V36" stroke={wood.edge} strokeWidth={2} />
        <Path d="M246 36H274L286 60H234Z" fill={wood.wood} />
        <Circle cx={260} cy={62} r={6} fill={lit ? skies.evening.orb : wood.frame} />
      </Svg>
    </View>
  );
}

// Goals or people as plants on a shelf. It adds a shelf for every three.
export function Room({ plants, open }: { plants: Plant[]; open: (id: string) => void }) {
  const c = usePalette();
  const { settings } = usePreferences();
  const wood = c.isDark ? furniture.dark : furniture.light;
  const rows = Array.from({ length: Math.max(1, Math.ceil(plants.length / across)) }, (_, i) =>
    Array.from({ length: across }, (_, j) => plants[i * across + j] as Plant | undefined),
  );
  const board = <View style={{ height: 9, backgroundColor: wood.wood, borderBottomWidth: 3, borderColor: wood.edge }} />;
  return (
    <View style={ui.tight}>
      <Animated.View
        testID="room"
        entering={fadeIn()}
        style={{ borderRadius: radius.card, overflow: 'hidden', backgroundColor: wallOf(settings.wall)[c.isDark ? 'dark' : 'light'] }}
      >
        <Wallpiece />
        {rows.map((row, i) => (
          <View key={i} style={{ flexDirection: 'row', paddingHorizontal: s.md, paddingBottom: s.lg }}>
            {row.map((plant, j) =>
              plant ? (
                <Pressable
                  key={plant.id}
                  accessibilityRole="button"
                  accessibilityLabel={`Open ${plant.name}, ${stageNames[plant.stage]}${plant.tended ? ', watered this week' : ''}`}
                  onPress={() => open(plant.id)}
                  style={{ flex: 1 }}
                >
                  <Animated.View key={plant.stage} entering={fadeIn()}>
                    <Pot plant={plant} />
                  </Animated.View>
                  {board}
                  <View style={{ alignItems: 'center', paddingTop: s.sm, paddingHorizontal: s.xs }}>
                    <Label kind="label" lines={2} center>
                      {plant.name}
                    </Label>
                  </View>
                </Pressable>
              ) : (
                <View key={j} style={{ flex: 1, paddingTop: 92 }}>
                  {board}
                </View>
              ),
            )}
          </View>
        ))}
        <View style={{ height: 22, backgroundColor: wood.wood, borderTopWidth: 5, borderColor: wood.frame }} />
      </Animated.View>
      <Label kind="label" color={c.muted}>
        {roomText(plants)}
      </Label>
    </View>
  );
}
