import { useState } from 'react';
import { StyleSheet } from 'react-native';
import { useMutation } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { phoneToE164 } from '@shared/format';
import { api } from '@/api';
import { haptic } from '@/lib/haptics';
import { openPrivacy } from '@/lib/links';
import { useErrorText } from '@/lib/useErrorText';
import { AuthShell, leaveAuth } from '@/screens/AuthShell';
import { PasswordField, PhoneField } from '@/screens/AuthFields';
import { useAuth } from '@/store/auth';
import { useTheme } from '@/theme';
import { PrimaryButton } from '@/ui/Buttons';
import { ErrorBanner, Field } from '@/ui/Field';
import { Text } from '@/ui/Text';

export default function RegisterScreen() {
  const theme = useTheme();
  const { t } = useTranslation();
  const errorText = useErrorText();
  const signIn = useAuth((s) => s.signIn);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('+7 ');
  const [password, setPassword] = useState('');
  const [repeat, setRepeat] = useState('');
  const [submitted, setSubmitted] = useState(false);

  const e164 = phoneToE164(phone);
  const cleanName = name.trim();
  const errors = {
    name: cleanName.length < 2 || cleanName.length > 40 ? t('auth.errName') : null,
    phone: e164 === null ? t('auth.errPhone') : null,
    password: password.length < 8 ? t('auth.errPasswordShort') : null,
    repeat: repeat !== password ? t('auth.errRepeat') : null,
  };
  const shown = (key: keyof typeof errors) => (submitted ? errors[key] : null);

  const register = useMutation({
    mutationFn: async (data: { name: string; phone: string; password: string }) => signIn(await api.register(data)),
    onSuccess: () => {
      haptic.success();
      leaveAuth();
    },
    onError: haptic.error,
  });

  const submit = () => {
    setSubmitted(true);
    if (e164 !== null && Object.values(errors).every((e) => e === null)) {
      register.mutate({ name: cleanName, phone: e164, password });
    }
  };

  return (
    <AuthShell mode="register">
      <Field label={t('auth.name')} value={name} onChangeText={setName} error={shown('name')} maxLength={40} autoComplete="name" textContentType="name" />
      <PhoneField value={phone} onChange={setPhone} error={shown('phone')} />
      <PasswordField label={t('auth.password')} hint={t('auth.passwordHint')} fresh value={password} onChange={setPassword} error={shown('password')} />
      <PasswordField label={t('auth.repeat')} fresh value={repeat} onChange={setRepeat} error={shown('repeat')} />
      {register.isError && <ErrorBanner text={errorText(register.error)} />}
      <Text variant="small" color={theme.textSecondary} style={styles.hint}>
        {t('auth.registerHint')}.{' '}
        <Text variant="small" color={theme.brassText} accessibilityRole="link" onPress={() => void openPrivacy()}>
          {t('account.privacy')}
        </Text>
      </Text>
      <PrimaryButton title={t('auth.create')} onPress={submit} loading={register.isPending} />
    </AuthShell>
  );
}

const styles = StyleSheet.create({ hint: { marginVertical: 16 } });
