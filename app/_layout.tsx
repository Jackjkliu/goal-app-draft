import { Slot } from 'expo-router';
import { LocalProfile } from '../src/LocalProfile';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { Text } from 'react-native';
import { readPreferences, writePreferences } from '../src/storage';
import { PreferencesContext, defaults, usePalette } from '../src/theme';

function Session() {
  const c = usePalette();
  return (
    <>
      <StatusBar style={c.isDark ? 'light' : 'dark'} />
      <Slot />
    </>
  );
}
export default function Layout() {
  const [settings, set] = useState<typeof defaults>();
  const [error, setError] = useState(false);
  useEffect(() => {
    try {
      set({ ...defaults, ...readPreferences() });
    } catch {
      set(defaults);
      setError(true);
    }
  }, []);
  const [session, restart] = useState(0);
  if (!settings) return null;
  return (
    <PreferencesContext.Provider
      value={{
        settings,
        update: (patch) => {
          const next = { ...settings, ...patch };
          set(next);
          try {
            writePreferences(next);
            setError(false);
          } catch {
            setError(true);
          }
        },
        reset: () => {
          set(defaults);
          setError(false);
          restart((n) => n + 1);
        },
      }}
    >
      {error && (
        <Text accessibilityRole="alert" style={{ padding: 18, paddingTop: 50 }}>
          Device storage unavailable. Settings may reset on refresh.
        </Text>
      )}
      <LocalProfile>
        <Session key={session} />
      </LocalProfile>
    </PreferencesContext.Provider>
  );
}
