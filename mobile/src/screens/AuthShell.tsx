import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useTheme } from '@/theme';
import { SegmentedControl } from '@/ui/Buttons';
import { Card } from '@/ui/Card';
import { Screen } from '@/ui/Screen';
import { Text } from '@/ui/Text';

type Mode = 'login' | 'register';

export function AuthShell({ mode, children }: { mode: Mode; children: ReactNode }) {
  const theme = useTheme();
  const { t } = useTranslation();
  return (
    <Screen title={t('auth.title')} tabBar={false}>
      <SegmentedControl<Mode>
        value={mode}
        onChange={(next) => {
          if (next !== mode) router.replace(next === 'login' ? '/auth/login' : '/auth/register');
        }}
        options={[
          { value: 'login', label: t('auth.byPhone').toUpperCase() },
          { value: 'register', label: t('auth.register').toUpperCase() },
        ]}
      />
      <View style={styles.gap} />
      <Card kind="highlight">
        <Text variant="section" color={theme.brassText}>
          {t('auth.data')}
        </Text>
        {children}
      </Card>
    </Screen>
  );
}

/** Возврат туда, откуда попросили войти; если истории нет — в Профиль. */
export function leaveAuth(): void {
  if (router.canGoBack()) router.back();
  else router.replace('/profile');
}

const styles = StyleSheet.create({ gap: { height: 20 } });
