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
export const handwriting = Caveat_500Medium;
export const FontContext = createContext<ReturnType<typeof useAppFonts> | null>(null);
export const useType = () => useContext(FontContext)!;

export function useAppFonts() {
  const [ready, error] = useFonts(sources);
  const [measured, setMeasured] = useState(Platform.OS !== 'web' || !sources.Sentient);
  useEffect(() => {
    if (!ready || measured) return;
    let active = true;
    // On web, registration can finish before the browser has downloaded the face.
    document.fonts
      .load('40px Sentient')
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
    serif: ready && sources.Sentient ? 'Sentient' : Platform.OS === 'ios' ? 'Georgia' : 'serif',
    sans: ready && sources.Satoshi ? 'Satoshi' : undefined,
    script: ready ? 'Caveat' : undefined,
  };
}
