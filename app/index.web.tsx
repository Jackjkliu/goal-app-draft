import { SafeAreaView } from 'react-native-safe-area-context';
import { Goals } from '../src/Goals';
import { useLocalSearchParams } from 'expo-router';
import { usePalette } from '../src/theme';

export default function PhonePreview() {
  const c = usePalette();
  const { tab } = useLocalSearchParams();
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: c.bg }}>
      <Goals startTab={tab === 'network' ? 'Network' : tab === 'me' ? 'Me' : undefined} />
    </SafeAreaView>
  );
}
