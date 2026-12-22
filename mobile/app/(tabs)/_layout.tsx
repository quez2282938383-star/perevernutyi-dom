import { Tabs } from 'expo-router/js-tabs';
import { useTheme } from '@/theme';
import { TabBar } from '@/ui/TabBar';

export default function TabsLayout() {
  const theme = useTheme();
  return (
    <Tabs
      backBehavior="history"
      tabBar={(props) => <TabBar {...props} />}
      screenOptions={{ headerShown: false, animation: 'shift', sceneStyle: { backgroundColor: theme.bg } }}
    >
      <Tabs.Screen name="home" />
      <Tabs.Screen name="guide" />
      <Tabs.Screen name="qr/index" />
      <Tabs.Screen name="tickets/index" />
      <Tabs.Screen name="profile" />
    </Tabs>
  );
}
