import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, StyleSheet, View } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import { Inter_400Regular, Inter_400Regular_Italic, Inter_500Medium, Inter_600SemiBold, Inter_700Bold } from '@expo-google-fonts/inter';
import { JetBrainsMono_700Bold } from '@expo-google-fonts/jetbrains-mono';
import { Oswald_700Bold } from '@expo-google-fonts/oswald';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useFonts } from 'expo-font';
import { Stack, router, usePathname, type ErrorBoundaryProps } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import { useTranslation } from 'react-i18next';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { applyLanguage } from '@/i18n';
import { scheduleReminders, setupNotifications, useNoticePath } from '@/lib/notify';
import { syncAll } from '@/lib/sync';
import { useAuth } from '@/store/auth';
import { useCart } from '@/store/cart';
import { useContent } from '@/store/content';
import { useSettings } from '@/store/settings';
import { useTickets } from '@/store/tickets';
import { PADDING, useTheme } from '@/theme';
import { OutlineButton } from '@/ui/Buttons';
import { Card } from '@/ui/Card';
import { Curtain } from '@/ui/Curtain';
import { Text } from '@/ui/Text';

void SplashScreen.preventAutoHideAsync();

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: false, networkMode: 'always' }, mutations: { networkMode: 'always' } },
});

function CrashScreen({ onRetry }: { onRetry: () => void }) {
  const theme = useTheme();
  const { t } = useTranslation();
  return (
    <View style={[styles.crash, { backgroundColor: theme.bg }]}>
      <Card kind="highlight" style={styles.crashCard}>
        <Text variant="title">{t('errors.unknown')}</Text>
        <Text color={theme.textSecondary}>{t('errors.crashText')}</Text>
        <OutlineButton title={t('common.retry')} tone="brass" onPress={onRetry} />
      </Card>
    </View>
  );
}

export function ErrorBoundary({ retry }: ErrorBoundaryProps) {
  useEffect(() => SplashScreen.hide(), []);
  return <CrashScreen onRetry={() => void retry()} />;
}

/** Локальные данные: тема, язык, контент, корзина, аккаунт, билеты. */
async function hydrate(): Promise<void> {
  await useSettings.getState().hydrate();
  applyLanguage(useSettings.getState().lang);
  await useContent.getState().hydrate();
  await Promise.all([
    useCart.getState().hydrate(),
    useAuth.getState().hydrate(),
    useTickets.getState().hydrate(),
  ]);
}

type BootState = 'loading' | 'ready' | 'failed';

/** Открывает экран по нажатому уведомлению, когда загрузочный экран уже позади. */
function NoticeOpener() {
  const notice = useNoticePath();
  const id = notice?.id ?? null;
  const path = notice?.path ?? null;
  const pathname = usePathname();
  const started = pathname !== '/';
  const opened = useRef<string | null>(null);
  useEffect(() => {
    if (path === null || !started || opened.current === id) return;
    opened.current = id;
    router.navigate(path);
  }, [id, path, started]);
  return null;
}

export default function RootLayout() {
  const theme = useTheme();
  const [boot, setBoot] = useState<BootState>('loading');
  const [fontsLoaded, fontError] = useFonts({
    Oswald_700Bold,
    Inter_400Regular,
    Inter_400Regular_Italic,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
    JetBrainsMono_700Bold,
  });

  const start = useCallback(() => {
    hydrate().then(
      () => setBoot('ready'),
      () => setBoot('failed'),
    );
  }, []);
  useEffect(start, [start]);

  const visible = boot !== 'loading' && (fontsLoaded || fontError !== null);
  useEffect(() => {
    if (visible) SplashScreen.hide();
  }, [visible]);

  useEffect(() => useSettings.subscribe((next, prev) => {
    if (next.lang !== prev.lang) applyLanguage(next.lang);
  }), []);

  useEffect(() => {
    void SystemUI.setBackgroundColorAsync(theme.bg);
  }, [theme.bg]);

  // Синхронизация: при запуске, возврате на экран и появлении сети.
  useEffect(() => {
    if (boot !== 'ready') return;
    const app = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      void syncAll();
      // Разрешение могли включить в настройках телефона.
      void setupNotifications(false);
    });
    const net = NetInfo.addEventListener((state) => {
      if (state.isConnected === true) void syncAll();
    });
    return () => {
      app.remove();
      net();
    };
  }, [boot]);

  // Напоминания о визите следуют за билетами и языком.
  useEffect(() => {
    if (boot !== 'ready') return;
    void setupNotifications(false);
    const tickets = useTickets.subscribe((next, prev) => {
      if (next.tickets !== prev.tickets) void scheduleReminders();
    });
    const settings = useSettings.subscribe((next, prev) => {
      if (next.lang !== prev.lang) void scheduleReminders();
    });
    const account = useAuth.subscribe((next, prev) => {
      if (next.hasSession && (!prev.hasSession || next.user?.id !== prev.user?.id)) void setupNotifications(false);
    });
    return () => {
      account();
      tickets();
      settings();
    };
  }, [boot]);

  if (!visible) return null;
  if (boot === 'failed') return <CrashScreen onRetry={start} />;
  return (
    <GestureHandlerRootView style={styles.flex}>
      <QueryClientProvider client={queryClient}>
        <StatusBar style={theme.dark ? 'light' : 'dark'} />
        <Stack screenOptions={{ headerShown: false, animation: 'fade', contentStyle: { backgroundColor: theme.bg } }}>
          <Stack.Screen name="index" options={{ animation: 'none' }} />
        </Stack>
        <Curtain />
        <NoticeOpener />
      </QueryClientProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  crash: { flex: 1, justifyContent: 'center', padding: PADDING },
  crashCard: { gap: 12 },
});
