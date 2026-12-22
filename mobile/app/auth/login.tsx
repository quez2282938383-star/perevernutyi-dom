import { useState } from 'react';
import { StyleSheet } from 'react-native';
import { useMutation } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { phoneToE164 } from '@shared/format';
import { api } from '@/api';
import { haptic } from '@/lib/haptics';
import { syncAll } from '@/lib/sync';
import { useErrorText } from '@/lib/useErrorText';
import { AuthShell, leaveAuth } from '@/screens/AuthShell';
import { PasswordField, PhoneField } from '@/screens/AuthFields';
import { useAuth } from '@/store/auth';
import { useTheme } from '@/theme';
import { PrimaryButton } from '@/ui/Buttons';
import { ErrorBanner } from '@/ui/Field';
import { Press } from '@/ui/Press';
import { Text } from '@/ui/Text';

export default function LoginScreen() {
  const theme = useTheme();
  const { t } = useTranslation();
  const errorText = useErrorText();
  const signIn = useAuth((s) => s.signIn);
  const [phone, setPhone] = useState('+7 ');
  const [password, setPassword] = useState('');
  const [submitted, setSubmitted] = useState(false);

  const e164 = phoneToE164(phone);
  const phoneError = submitted && e164 === null ? t('auth.errPhone') : null;
  const passwordError = submitted && password === '' ? t('auth.errPassword') : null;

  const login = useMutation({
    mutationFn: async (data: { phone: string; password: string }) => signIn(await api.login(data)),
    onSuccess: () => {
      haptic.success();
      void syncAll();
      leaveAuth();
    },
    onError: haptic.error,
  });

  const submit = () => {
    setSubmitted(true);
    if (e164 !== null && password !== '') login.mutate({ phone: e164, password });
  };

  return (
    <AuthShell mode="login">
      <PhoneField value={phone} onChange={setPhone} error={phoneError} />
      <PasswordField label={t('auth.password')} value={password} onChange={setPassword} error={passwordError} />
      {login.isError && <ErrorBanner text={errorText(login.error)} />}
      <Text variant="small" color={theme.textSecondary} style={styles.hint}>
        {t('auth.loginHint')}
      </Text>
      <PrimaryButton title={t('auth.login')} onPress={submit} loading={login.isPending} />
      <Press onPress={() => router.push({ pathname: '/auth/forgot', params: { phone } })} accessibilityRole="link" style={styles.forgot}>
        <Text variant="desc" font="medium" color={theme.brassText} align="center">
          {t('forgot.link')}
        </Text>
      </Press>
    </AuthShell>
  );
}

const styles = StyleSheet.create({ hint: { marginVertical: 16 }, forgot: { minHeight: 44, justifyContent: 'center', marginTop: 8 } });
