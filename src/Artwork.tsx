import { createContext, useContext } from 'react';
import { Image, StyleSheet } from 'react-native';
import Svg, { Circle, Path, Rect, G } from 'react-native-svg';
import type { Picture } from './data';
import { photo as p, goals } from './theme';

const icons = {
  bell: 'M5 10a7 7 0 0 1 14 0v3l2 4H3l2-4zM10 20q2 3 4 0M12 2v1',
  me: 'M17 7a5 5 0 1 1-10 0 5 5 0 1 1 10 0M3 22a9 8 0 0 1 18 0',
  settings:
    'M9 2h6l.6 3 2 .9 2.7-1.2 2.1 4-2.3 2v2.6l2.3 2-2.1 4-2.7-1.2-2 .9-.6 3H9l-.6-3-2-.9-2.7 1.2-2.1-4 2.3-2v-2.6l-2.3-2 2.1-4 2.7 1.2 2-.9zM15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0',
  add: 'M12 4v16M4 12h16',
  list: 'M3 5h1m4 0h13M3 12h1m4 0h13M3 19h1m4 0h13',
  stack: 'M2 8l10-5 10 5-10 5zM2 12l10 5 10-5M2 16l10 5 10-5',
  lock: 'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3M12 15v2',
  people: 'M15 21v-2a6 6 0 0 0-12 0v2M13 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0M17 4q6 4 0 7m0 3q5 1 4 7',
  group:
    'M15.5 9a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0M6 20.5a6 6 0 0 1 12 0M5.5 11.5a2.5 2.5 0 1 1 .5-5M1 18a5 5 0 0 1 3-3.6M18.5 11.5a2.5 2.5 0 1 0-.5-5M23 18a5 5 0 0 0-3-3.6',
  like: 'M12 21C5 15.5 2.5 12 2.5 8.5a4.75 4.75 0 0 1 9.5-1 4.75 4.75 0 0 1 9.5 1C21.5 12 19 15.5 12 21Z',
  // The creator's mark on an idea they like. A heart for now, until it gets its own icon.
  liked: 'M12 21C5 15.5 2.5 12 2.5 8.5a4.75 4.75 0 0 1 9.5-1 4.75 4.75 0 0 1 9.5 1C21.5 12 19 15.5 12 21Z',
  chat: 'M4 4h16v12h-9l-5 4v-4H4z',
  send: 'M12 20V4m-7 7 7-7 7 7',
  back: 'M20 12H4m7-7-7 7 7 7',
  right: 'M9 5l7 7-7 7',
  check: 'M3 12l6 6L21 5',
  edit: 'M3 21l1-6L16 3q2-2 5 2l-1 2L9 20zM14 5l5 5',
  flame: 'M12 2c1 6-5 6-4 11-2-1-2-3-2-4-6 9 0 13 6 13s13-7 0-20Z M12 14q-6 7 0 7t0-7Z',
  goal: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0M12 12h.1',
  trophy: 'M7 3h10v7a5 5 0 0 1-10 0zM7 5H3v1a4 4 0 0 0 4 4M17 5h4v1a4 4 0 0 1-4 4M12 15v4M8 21h8M10 19h4',
  sort: 'M7 4v16m-4-4 4 4 4-4M13 6h8M13 12h6M13 18h4',
  pin: 'M8 3h8M9.5 3v6L6 13v2h12v-2l-3.5-4V3M12 15v7',
  pinned: 'M8 3h8M9.5 3v6L6 13v2h12v-2l-3.5-4V3M12 15v7',
  help: 'M8 8.5a4 4 0 1 1 6 3.5c-1.5.9-2 1.6-2 3.2M12 20h.1',
  photo: 'M3 4h18v16H3zM3 17l5-5 4 4 4-6 5 7M9 8a1 1 0 1 1-2 0 1 1 0 1 1 2 0',
};
export type SymbolName = keyof typeof icons;
// True for text and icons right on top of a photo, which then get a dark edge to stay readable.
export const OnPhoto = createContext(false);

export function Icon({ name, color, n = 22 }: { name: SymbolName; color: string; n?: number }) {
  const edged = useContext(OnPhoto);
  return (
    <Svg width={n} height={n} viewBox="0 0 24 24">
      {edged && <Path d={icons[name]} stroke={p.edge} strokeWidth={4.5} strokeLinecap="round" strokeLinejoin="round" fill="none" />}
      <Path
        d={icons[name]}
        stroke={color}
        strokeWidth={name === 'flame' ? 1 : 1.75}
        strokeLinecap="round"
        strokeLinejoin="round"
        fill={name === 'flame' || name === 'liked' || name === 'pinned' ? color : 'none'}
        fillRule="evenodd"
      />
    </Svg>
  );
}

// Local landscape studies for the sample running and sketchbook entries.
export function Artwork({ picture }: { picture: Picture }) {
  if ('uri' in picture && picture.crop) {
    const { x, y, width, height } = picture.crop;
    return (
      <Image
        source={{ uri: picture.uri }}
        resizeMode="stretch"
        style={{
          position: 'absolute',
          left: `${x * 100}%`,
          top: `${y * 100}%`,
          width: `${width * 100}%`,
          height: `${height * 100}%`,
        }}
      />
    );
  }
  if ('uri' in picture)
    return <Image source={{ uri: picture.uri }} resizeMode="cover" style={StyleSheet.absoluteFill} />;
  const { art } = picture;
  const lake = art === 'lake',
    evening = art === 'hills';
  return (
    <Svg
      style={StyleSheet.absoluteFill}
      width="100%"
      height="100%"
      viewBox="0 0 400 360"
      preserveAspectRatio="xMidYMid slice"
    >
      <Rect width="400" height="360" fill={evening ? goals.rose : lake ? goals.sky : p.dusk} />
      <Circle cx={lake ? 112 : 266} cy={evening ? 130 : 100} r={evening ? 49 : 34} fill={p.ink} />
      <Path
        fill={evening ? goals.clay : p.mist}
        d="M0 145L50 109 67 118 125 64 149 94 161 89 230 148 306 103 351 128 400 91V360H0Z"
      />
      <Path fill={p.hill} d="M0 109Q60 125 110 149T242 153Q307 116 400 143V360H0Z" />
      <Path fill={lake ? p.water : goals.moss} d="M0 180Q120 156 250 181T400 143V360H0Z" />
      {lake ? (
        <Path stroke={p.mist} strokeWidth={3} d="M76 197h73m-84 9h60m-10 9h47m-85 9h52" />
      ) : (
        <Path
          fill={p.dusk}
          d="M200 174C337 199 81 205 206 242S388 287 339 360H125C260 274 32 250 146 216S264 190 200 174"
        />
      )}
      <G fill={p.pine}>
        <Path d="M0 190Q95 204 166 360H0ZM400 168Q339 193 266 360H400Z" />
        {[18, 54, 84, 310, 353, 388].map((x, i) => (
          <Path
            key={x}
            transform={`translate(${x} ${224 + Math.sin(i) * 23}) scale(${0.55 + (i % 3) * 0.17})`}
            d="M0 -131L-22 -73H-14L-33 -33H-23L-46 8H46L23 -33H33L14 -73H22Z"
          />
        ))}
      </G>
    </Svg>
  );
}
