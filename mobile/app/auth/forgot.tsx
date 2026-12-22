import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useMutation } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { MessageCircle, Send } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { phoneToE164 } from '@shared/format';
import { api } from '@/api';
import { haptic } from '@/lib/haptics';
import { openTelegramBot, openWhatsApp } from '@/lib/links';
import { syncAll } from '@/lib/sync';
import { useErrorText } from '@/lib/useErrorText';
import { PasswordField, PhoneField } from '@/screens/AuthFields';
import { useAuth } from '@/store/auth';
import { useContent } from '@/store/content';
import { useTheme } from '@/theme';
import { OutlineButton, PrimaryButton } from '@/ui/Buttons';
import { Card } from '@/ui/Card';
import { ErrorBanner, Field } from '@/ui/Field';
import { Screen } from '@/ui/Screen';
import { Text } from '@/ui/Text';

/** Забыли пароль: код из Telegram или WhatsApp, затем новый пароль. */
export default function ForgotScreen() {
  const theme = useTheme();
  const { t } = useTranslation();
  const errorText = useErrorText();
  const signIn = useAuth((s) => s.signIn);
  const bot = useContent((s) => s.settings.telegramBot);
  const params = useLocalSearchParams<{ phone?: string }>();
  const [phone, setPhone] = useState(params.phone ?? '+7 ');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [submitted, setSubmitted] = useState(false);

  const e164 = phoneToE164(phone);
  const errors = {
    phone: e164 === null ? t('auth.errPhone') : null,
    code: code.length !== 6 ? t('forgot.errCode') : null,
    password: password.length < 8 ? t('auth.errPasswordShort') : null,
  };
  const reset = useMutation({
    mutationFn: async (data: { phone: string; code: string; password: string }) => signIn(await api.resetPassword(data)),
    onSuccess: () => {
      haptic.success();
      void syncAll();
      // Под этим экраном лежит «Вход»: возвращаемся туда, откуда человек пришёл входить.
      if (router.canDismiss()) router.dismiss(2);
      else router.replace('/profile');
    },
    onError: haptic.error,
  });
  const submit = () => {
    setSubmitted(true);
    if (e164 !== null && Object.values(errors).every((e) => e === null)) reset.mutate({ phone: e164, code, password });
  };

  return (
    <Screen title={t('forgot.title')} tabBar={false}>
      <Card>
        <Text variant="section" color={theme.brassText}>
          {t('forgot.step1')}
        </Text>
        <Text variant="desc" color={theme.textSecondary} style={styles.text}>
          {t(bot === null ? 'forgot.textWhatsApp' : 'forgot.text')}
        </Text>
        <View style={styles.ways}>
          {bot !== null && (
            <OutlineButton title={t('forgot.telegram')} icon={<Send size={18} color={theme.brassText} strokeWidth={1.75} />} onPress={() => void openTelegramBot(bot)} />
          )}
          <OutlineButton
            title={t('forgot.whatsapp')}
            icon={<MessageCircle size={18} color={theme.brassText} strokeWidth={1.75} />}
            onPress={() => void openWhatsApp(t('forgot.message', { phone: e164 === null ? '' : phone }).trim())}
          />
        </View>
      </Card>
      <Card style={styles.second}>
        <Text variant="section" color={theme.brassText}>
          {t('forgot.step2')}
        </Text>
        <PhoneField value={phone} onChange={setPhone} error={submitted ? errors.phone : null} />
        <Field
          label={t('forgot.code')}
          value={code}
          onChangeText={(raw) => setCode(raw.replace(/\D/g, '').slice(0, 6))}
          error={submitted ? errors.code : null}
          mono
          keyboardType="number-pad"
          autoComplete="one-time-code"
          textContentType="oneTimeCode"
          placeholder="000000"
        />
        <PasswordField label={t('forgot.password')} hint={t('auth.passwordHint')} fresh value={password} onChange={setPassword} error={submitted ? errors.password : null} />
        {reset.isError && <ErrorBanner text={errorText(reset.error)} />}
        <PrimaryButton title={t('forgot.submit')} onPress={submit} loading={reset.isPending} style={styles.submit} />
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({ text: { marginTop: 8 }, ways: { gap: 10, marginTop: 14 }, second: { marginTop: 14 }, submit: { marginTop: 20 } });
