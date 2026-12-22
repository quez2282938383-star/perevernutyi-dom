import { Stack } from 'expo-router';
import { useTheme } from '@/theme';

/** Глубокая ссылка внутрь раздела сохраняет под собой его первый экран. */
export const unstable_settings = { initialRouteName: 'index' };

export default function SectionLayout() {
  const theme = useTheme();
  return <Stack screenOptions={{ headerShown: false, animation: 'slide_from_right', contentStyle: { backgroundColor: theme.bg } }} />;
}
