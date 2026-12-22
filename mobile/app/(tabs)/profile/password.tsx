import { useState } from 'react';
import { Alert, StyleSheet } from 'react-native';
import { useMutation } from '@tanstack/react-query';
import { Redirect } from 'expo-router';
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
import { goBack, Screen } from '@/ui/Screen';
import { Text } from '@/ui/Text';

export default function PasswordScreen() {
  const theme = useTheme();
  const { t } = useTranslation();
  const errorText = useErrorText();
  const { user, signIn } = useAuth();
  const [current, setCurrent] = useState('');
  const [password, setPassword] = useState('');
  const [repeat, setRepeat] = useState('');
  const [submitted, setSubmitted] = useState(false);

  const errors = {
    current: current === '' ? t('auth.errPassword') : null,
    password: password.length < 8 ? t('auth.errPasswordShort') : null,
    repeat: repeat !== password ? t('auth.errRepeat') : null,
  };
  const shown = (key: keyof typeof errors) => (submitted ? errors[key] : null);
  const change = useMutation({
    mutationFn: async (data: { current: string; password: string }) => signIn(await api.changePassword(data)),
    onSuccess: () => {
      haptic.success();
      goBack();
      Alert.alert(t('account.passwordChanged'));
    },
    onError: haptic.error,
  });
  const submit = () => {
    setSubmitted(true);
    if (Object.values(errors).every((e) => e === null)) change.mutate({ current, password });
  };

  if (user === null) return <Redirect href="/profile" />;
  return (
    <Screen title={t('account.password')}>
      <Card style={styles.card}>
        <PasswordField label={t('account.passwordCurrent')} value={current} onChange={setCurrent} error={shown('current')} />
        <PasswordField label={t('forgot.password')} hint={t('auth.passwordHint')} fresh value={password} onChange={setPassword} error={shown('password')} />
        <PasswordField label={t('auth.repeat')} fresh value={repeat} onChange={setRepeat} error={shown('repeat')} />
        {change.isError && <ErrorBanner text={errorText(change.error)} />}
        <Text variant="small" color={theme.textSecondary} style={styles.hint}>
          {t('account.passwordHint')}
        </Text>
        <PrimaryButton title={t('account.save')} icon="check" onPress={submit} loading={change.isPending} />
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({ card: { paddingTop: 2 }, hint: { marginVertical: 14 } });
