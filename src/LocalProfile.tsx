import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { View } from 'react-native';
import { Button, Label, ui } from './ui';
import { load, store } from './storage';
import type { Snapshot } from './snapshot';
import { usePalette } from './theme';
import { FontContext, useAppFonts } from './fonts';

const Local = createContext<{
  saved: Snapshot | null;
  commit: (data: Snapshot | null, done: () => void) => void;
}>({ saved: null, commit: () => {} });
export const useLocalProfile = () => useContext(Local);

export function LocalProfile({ children }: { children: ReactNode }) {
  const c = usePalette();
  const fonts = useAppFonts();
  const [saved, setSaved] = useState<Snapshot | null>();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  async function read() {
    setFailed(false);
    try {
      setSaved(await load());
    } catch {
      setFailed(true);
    }
  }
  useEffect(() => {
    void read();
  }, []);
  async function commit(data: Snapshot | null, done: () => void) {
    if (busy) return;
    setBusy(true);
    setFailed(false);
    try {
      await store(data);
      setSaved(data);
      done();
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      {failed && (
        <FontContext.Provider value={fonts}>
          <View
            accessibilityRole="alert"
            style={[ui.block, { padding: 20, paddingTop: 52, backgroundColor: c.surface }]}
          >
            {saved === undefined ? (
              <>
                <Label>Couldn’t open your saved profile. Check device storage and try again.</Label>
                <Button label="Try again" onPress={read} />
              </>
            ) : (
              <Label>Changes weren’t saved. Check available storage and try again.</Label>
            )}
          </View>
        </FontContext.Provider>
      )}
      {saved !== undefined && (
        <Local.Provider value={{ saved, commit }}>
          <View style={ui.fill} pointerEvents={busy ? 'none' : 'auto'}>
            {children}
          </View>
        </Local.Provider>
      )}
    </View>
  );
}
