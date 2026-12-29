import { useState } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import { FirstGoal } from '../src/FirstGoal';
import { Goals } from '../src/Goals';
import { useLocalProfile } from '../src/LocalProfile';
import { usePalette } from '../src/theme';

export default function Intro() {
  const { saved } = useLocalProfile();
  const [returning] = useState(!!saved);
  const c = usePalette();
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: c.bg }}>
      {returning ? <Goals /> : <FirstGoal>{(goal) => <Goals initial={goal} />}</FirstGoal>}
    </SafeAreaView>
  );
}
