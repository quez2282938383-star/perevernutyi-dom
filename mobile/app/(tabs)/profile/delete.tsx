import { useState } from 'react';
import { Alert, StyleSheet } from 'react-native';
import { useMutation } from '@tanstack/react-query';
import { Redirect, router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { api } from '@/api';
import { haptic } from '@/lib/haptics';
import { useErrorText } from '@/lib/useErrorText';
import { PasswordField } from '@/screens/AuthFields';
import { useAuth } from '@/store/auth';
import { useTheme } from '@/theme';
import { PrimaryButton } from '@/ui/Buttons';
import { Card } from '@/ui/Card';
import { ErrorBanner } from '@/ui/Field';
import { Screen } from '@/ui/Screen';
import { Text } from '@/ui/Text';

/** Удаление аккаунта: предупреждение, пароль и ещё одно подтверждение. */
export default function DeleteAccountScreen() {
  const theme = useTheme();
  const { t } = useTranslation();
  const errorText = useErrorText();
  const { user, forget } = useAuth();
  const [password, setPassword] = useState('');

  const remove = useMutation({
    mutationFn: async (value: string) => {
      await api.deleteAccount(value);
      await forget();
    },
    onSuccess: () => {
      haptic.success();
      router.dismissTo('/profile');
      Alert.alert(t('account.deleted'));
    },
    onError: haptic.error,
  });
  const ask = () =>
    Alert.alert(t('account.deleteAsk'), t('account.deleteAskText'), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('account.deleteYes'), style: 'destructive', onPress: () => remove.mutate(password) },
    ]);

  if (user === null) return <Redirect href="/profile" />;
  return (
    <Screen title={t('account.delete')}>
      <Card kind="burgundy">
        <Text color={theme.onBurgundy}>{t('account.deleteText')}</Text>
      </Card>
      <Card style={styles.form}>
        <PasswordField label={t('auth.password')} value={password} onChange={setPassword} error={null} />
        {remove.isError && <ErrorBanner text={errorText(remove.error)} />}
        <PrimaryButton
          tone="burgundy"
          title={t('account.delete')}
          onPress={ask}
          disabled={password === ''}
          loading={remove.isPending}
          style={styles.button}
        />
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({ form: { marginTop: 16, paddingTop: 2 }, button: { marginTop: 20 } });
