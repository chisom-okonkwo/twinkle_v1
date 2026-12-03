import { useAppearance } from '../../components/design/appearance';
import { Tabs } from 'expo-router';
import { useEffect, useState } from 'react';
import { AccessibilityInfo, View } from 'react-native';
import { AppBottomNav } from '../../components/app-chrome';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { TAB_HEIGHT } from '../../components/design/tokens';

export default function MainTabs() {
  const { colors } = useAppearance();

  const insets=useSafeAreaInsets();
  const [reduced, setReduced] = useState(true);
  useEffect(() => {
    let active = true;
    void AccessibilityInfo.isReduceMotionEnabled().then(value => { if (active) setReduced(value); }).catch(() => {});
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduced);
    return () => { active = false; sub.remove(); };
  }, []);
  return <Tabs screenOptions={{ headerShown: false, animation: reduced ? 'none' : 'fade', sceneStyle: { backgroundColor: colors.canvas } }}
    tabBar={({ state }) => {
      const name = state.routes[state.index].name;
      return <View pointerEvents="box-none" style={{ position: 'absolute', bottom: 0, left: 0, right: 0, height: TAB_HEIGHT + insets.bottom, justifyContent: 'flex-end', maxWidth: 600, width: '100%', alignSelf: 'center', marginHorizontal: 'auto' }}>
        <AppBottomNav active={name === 'notes' ? 'Notes' : name === 'vibe' ? 'Bursts' : 'Home'} />
      </View>;
    }}>
    <Tabs.Screen name="index" options={{ title: 'Home' }} />
    <Tabs.Screen name="notes" options={{ title: 'Notes' }} />
    <Tabs.Screen name="vibe" options={{ title: 'Bursts' }} />
  </Tabs>;
}
