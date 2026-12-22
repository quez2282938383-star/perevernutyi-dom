import { useEffect, useState, type ReactNode, type Ref } from 'react';
import { Keyboard, KeyboardAvoidingView, RefreshControl, ScrollView, StyleSheet, View, type ScrollViewInstance } from 'react-native';
import { ArrowLeft } from 'lucide-react-native';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PADDING, TAB_BAR_HEIGHT, useTheme } from '@/theme';
import { Divider } from './Card';
import { Press } from './Press';
import { Text } from './Text';

export function goBack(): void {
  if (router.canGoBack()) router.back();
  else router.replace('/home');
}

export function ScreenHeader({ title }: { title: string }) {
  const theme = useTheme();
  const { t } = useTranslation();
  const { top } = useSafeAreaInsets();
  return (
    <View style={{ paddingTop: top, backgroundColor: theme.bg }}>
      <View style={styles.header}>
        <Press
          onPress={goBack}
          hitSlop={6}
          accessibilityRole="button"
          accessibilityLabel={t('common.back')}
          style={[
            styles.back,
            { backgroundColor: theme.card, borderColor: theme.burgundyBorder },
          ]}
        >
          <ArrowLeft size={20} color={theme.brassText} strokeWidth={2} />
        </Press>
        <Text variant="header" accessibilityRole="header" style={styles.headerTitle}>
          {title}
        </Text>
      </View>
      <Divider style={styles.headerDivider} />
    </View>
  );
}

export function useKeyboardVisible(): boolean {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', () => setVisible(true));
    const hide = Keyboard.addListener('keyboardDidHide', () => setVisible(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  return visible;
}

interface ScreenProps {
  children: ReactNode;
  /** Без заголовка шапка «назад» не показывается (только Главная). */
  title?: string;
  /** Запас под плавающий таб-бар. */
  tabBar?: boolean;
  padded?: boolean;
  onRefresh?: () => Promise<void>;
  scrollRef?: Ref<ScrollViewInstance>;
}

export function Screen({ children, title, tabBar = true, padded = true, onRefresh, scrollRef }: ScreenProps) {
  const theme = useTheme();
  const { top, bottom } = useSafeAreaInsets();
  const keyboard = useKeyboardVisible();
  const [refreshing, setRefreshing] = useState(false);

  const refresh = async (job: () => Promise<void>) => {
    setRefreshing(true);
    await job();
    setRefreshing(false);
  };

  const bottomSpace = tabBar && !keyboard ? TAB_BAR_HEIGHT + 32 + bottom : 24 + bottom;
  return (
    <KeyboardAvoidingView behavior="padding" style={[styles.flex, { backgroundColor: theme.bg }]}>
      {title !== undefined && <ScreenHeader title={title} />}
      <ScrollView
        ref={scrollRef}
        style={styles.flex}
        keyboardShouldPersistTaps="handled"
        indicatorStyle={theme.dark ? 'white' : 'black'}
        contentContainerStyle={{
          paddingTop: title === undefined ? top + 12 : 20,
          paddingBottom: bottomSpace,
          paddingHorizontal: padded ? PADDING : 0,
        }}
        {...(onRefresh === undefined
          ? {}
          : {
              refreshControl: (
                <RefreshControl
                  refreshing={refreshing}
                  onRefresh={() => void refresh(onRefresh)}
                  tintColor={theme.brass}
                  colors={[theme.brass]}
                  progressBackgroundColor={theme.card}
                />
              ),
            })}
      >
        {children}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: PADDING, paddingVertical: 14 },
  back: { width: 40, height: 40, borderRadius: 10, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { flex: 1 },
  headerDivider: { marginHorizontal: PADDING },
});
