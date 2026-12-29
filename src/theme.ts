import { useColorScheme } from 'react-native';
import { createContext, useContext } from 'react';
import { goalText } from './colors';

const dark = {
  bg: '#12110F',
  surface: '#1C1A17',
  raised: '#282520',
  text: '#F4EFE6',
  muted: '#A9A297',
  ember: '#F47A4D',
  aurora: '#74D2DE',
  success: '#9CC17B',
  violet: '#CAB4F2',
  gold: '#EBD583',
  ruby: '#FF838A',
  copper: '#EAA97A',
  lime: '#C9DB74',
  fern: '#92CE85',
  jade: '#62D5AA',
  sky: '#80C9F5',
  ocean: '#92B1FF',
  iris: '#B3A4FF',
  orchid: '#E8A2E9',
  rose: '#FFA6CC',
  slate: '#B8C2D2',
};
const light = {
  bg: '#F7F2E8',
  surface: '#FFFDF8',
  raised: '#EBE4D7',
  text: goalText,
  muted: '#655E54',
  ember: '#B23F17',
  aurora: '#136A7A',
  success: '#47682B',
  violet: '#67448B',
  gold: '#775606',
  ruby: '#AD263F',
  copper: '#8D4A25',
  lime: '#58650C',
  fern: '#356629',
  jade: '#126744',
  sky: '#116493',
  ocean: '#3056AE',
  iris: '#5140A5',
  orchid: '#882989',
  rose: '#A12B67',
  slate: '#495B74',
};
export * from './colors';
export const starlight = { rim: '#AB641B', face: '#FBC75E', glint: '#FFF1B8', shadow: '#DF8B32' };
export const photo = {
  ink: light.surface,
  // Even and dark enough for small white text on a bright photo.
  veil: '#12110FA3',
  shade: ['#12110F05', '#12110F50', '#12110FF5'] as const,
  scrim: '#12110F80',
  // Around text on a photo that isn't darkened.
  edge: '#12110FCC',
  pine: '#203B35',
  hill: '#487062',
  mist: '#AEC5AE',
  dusk: '#F0B990',
  water: '#679494',
};
export const size = { display: 40, title: 28, heading: 20, body: 16, label: 13 };
export const space = { xs: 4, sm: 8, md: 12, lg: 16, side: 20, xl: 24, xxl: 32, wide: 48 };
export const radius = { card: 24, input: 16, pill: 999 };
export const flames = {
  ruby: 'Ruby',
  ember: 'Ember',
  copper: 'Copper',
  gold: 'Gold',
  lime: 'Lime',
  fern: 'Fern',
  jade: 'Jade',
  aurora: 'Aurora',
  sky: 'Sky',
  ocean: 'Ocean',
  iris: 'Iris',
  violet: 'Violet',
  orchid: 'Orchid',
  rose: 'Rose',
  slate: 'Slate',
};
export type Flame = keyof typeof flames;
export type Preferences = {
  mode: 'System' | 'Light' | 'Dark';
  shared: Flame;
  personal: Flame;
  daily: Flame;
  trophy: Flame;
  reminders: boolean;
  nudges: boolean;
  votes: boolean;
};
export const defaults: Preferences = {
  mode: 'System',
  shared: 'ember',
  personal: 'aurora',
  daily: 'gold',
  trophy: 'fern',
  reminders: true,
  nudges: true,
  votes: false,
};
export const PreferencesContext = createContext<{
  settings: Preferences;
  update: (patch: Partial<Preferences>) => void;
  reset: () => void;
}>({ settings: defaults, update: () => {}, reset: () => {} });
export const usePreferences = () => useContext(PreferencesContext);
export function usePalette() {
  const system = useColorScheme();
  const { settings } = usePreferences();
  const isDark = settings.mode === 'System' ? system === 'dark' : settings.mode === 'Dark';
  const base = isDark ? dark : light;
  return { ...base, isDark, shared: base[settings.shared], personal: base[settings.personal], daily: base[settings.daily], trophy: base[settings.trophy] };
}
