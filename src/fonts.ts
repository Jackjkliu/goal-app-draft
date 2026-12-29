import { Platform } from 'react-native';
import { createContext, useContext, useState, useEffect } from 'react';
import { useFonts, type FontSource } from 'expo-font';
import { Caveat_500Medium } from '@expo-google-fonts/caveat/500Medium';

const local = require.context('../assets', true, /^\.\/fonts\/(Sentient|Satoshi)-Regular\.otf$/);
const sources: Record<string, FontSource> = {
  Caveat: Caveat_500Medium,
};
for (const key of local.keys()) {
  sources[key.split('/').pop()!.split('-')[0]] = local(key) as FontSource;
}
// The online version gets both faces from Fontshare, whose licence doesn't allow
// putting the files in a public repo. Fontshare serves one family per request.
const hosted = Platform.OS === 'web' && process.env.EXPO_PUBLIC_FONTSHARE === '1';
let hostedFonts: Promise<unknown> | undefined;
function loadHosted() {
  const load = (family: string) =>
    new Promise<unknown>((done) => {
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = `https://api.fontshare.com/v2/css?f[]=${family.toLowerCase()}@400&display=swap`;
      link.onload = () => done(document.fonts.load('40px ' + family).catch(() => {}));
      link.onerror = done;
      document.head.appendChild(link);
    });
  // Start with the fallbacks if this is slow. The faces swap in when they arrive.
  hostedFonts ??= Promise.race([
    Promise.all(['Sentient', 'Satoshi'].map(load)),
    new Promise((done) => setTimeout(done, 2000)),
  ]);
  return hostedFonts;
}
export const handwriting = Caveat_500Medium;
export const FontContext = createContext<ReturnType<typeof useAppFonts> | null>(null);
export const useType = () => useContext(FontContext)!;

export function useAppFonts() {
  const [ready, error] = useFonts(sources);
  const [measured, setMeasured] = useState(Platform.OS !== 'web' || (!hosted && !sources.Sentient));
  useEffect(() => {
    if (measured || (!ready && !hosted)) return;
    let active = true;
    // On web, registration can finish before the browser has downloaded the face.
    (hosted ? loadHosted() : document.fonts.load('40px Sentient'))
      .catch(() => {})
      .then(() => {
        if (active) setMeasured(true);
      });
    return () => {
      active = false;
    };
  }, [ready, measured]);
  return {
    loaded: (ready && measured) || !!error,
    serif: hosted ? 'Sentient, Georgia, serif' : ready && sources.Sentient ? 'Sentient' : Platform.OS === 'ios' ? 'Georgia' : 'serif',
    sans: hosted
      ? 'Satoshi, -apple-system, system-ui, sans-serif'
      : ready && sources.Satoshi
        ? 'Satoshi'
        : undefined,
    script: ready ? 'Caveat' : undefined,
  };
}
