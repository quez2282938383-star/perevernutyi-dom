import { useState } from 'react';
import { Alert, Platform, StyleSheet } from 'react-native';
import { useMutation } from '@tanstack/react-query';
import Constants from 'expo-constants';
import { useTranslation } from 'react-i18next';
import { displayPhone } from '@shared/format';
import type { ReportPayload } from '@/api';
import { haptic } from '@/lib/haptics';
import { openInstagram, openPhone } from '@/lib/links';
import { sendReport } from '@/lib/sync';
import { useErrorText } from '@/lib/useErrorText';
import { useContent } from '@/store/content';
import { useSettings } from '@/store/settings';
import { useTheme } from '@/theme';
import { PrimaryButton } from '@/ui/Buttons';
import { Card } from '@/ui/Card';
import { ErrorBanner, Field } from '@/ui/Field';
import { goBack, Screen } from '@/ui/Screen';
import { Text } from '@/ui/Text';

function deviceMeta(): Record<string, string> {
  const { lang, theme } = useSettings.getState();
  const model = Platform.OS === 'android' ? `${Platform.constants.Brand} ${Platform.constants.Model}` : (Constants.deviceName ?? 'iPhone');
  return {
    appVersion: Constants.expoConfig?.version ?? '1.0.0',
    platform: Platform.OS,
    osVersion: String(Platform.Version),
    device: model,
    lang,
    theme,
  };
}

export default function ReportScreen() {
  const theme = useTheme();
  const { t } = useTranslation();
  const errorText = useErrorText();
  const settings = useContent((s) => s.settings);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [submitted, setSubmitted] = useState(false);

  const shortOk = title.trim().length >= 3;
  const longOk = body.trim().length >= 10;

  const send = useMutation({
    mutationFn: (payload: ReportPayload) => sendReport(payload),
    onSuccess: (outcome) => {
      haptic.success();
      Alert.alert(t(outcome === 'sent' ? 'report.sent' : 'report.queued'), undefined, [{ text: t('common.ok'), onPress: goBack }], {
        onDismiss: goBack,
        cancelable: true,
      });
    },
    onError: haptic.error,
  });

  const submit = () => {
    setSubmitted(true);
    if (shortOk && longOk) send.mutate({ title: title.trim(), body: body.trim(), meta: deviceMeta() });
  };

  return (
    <Screen title={t('report.title')}>
      <Card>
        <Text variant="section" color={theme.brassText}>
          {t('report.section')}
        </Text>
        <Field
          label={t('report.short')}
          placeholder={t('report.shortHint')}
          value={title}
          onChangeText={setTitle}
          maxLength={120}
          error={submitted && !shortOk ? t('report.errShort') : null}
        />
        <Field
          label={t('report.long')}
          placeholder={t('report.longHint')}
          value={body}
          onChangeText={setBody}
          maxLength={2000}
          multiline
          error={submitted && !longOk ? t('report.errLong') : null}
        />
        {send.isError && <ErrorBanner text={errorText(send.error)} />}
        <PrimaryButton title={t('report.send')} onPress={submit} loading={send.isPending} style={styles.send} />
      </Card>
      <Card kind="burgundy" style={styles.contact}>
        <Text variant="section" color={theme.onBurgundyAccent}>
          {t('report.contact')}
        </Text>
        <Text color={theme.onBurgundy}>
          {t('report.contactBefore')}
          <Text font="bold" color={theme.onBurgundy} accessibilityRole="link" onPress={() => void openPhone()}>
            {displayPhone(settings.phone)}
          </Text>
          {t('report.contactMiddle')}
          <Text font="bold" color={theme.onBurgundy} accessibilityRole="link" onPress={() => void openInstagram()}>
            {`@${settings.instagram}`}
          </Text>
          {t('report.contactAfter')}
        </Text>
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({ send: { marginTop: 18 }, contact: { marginTop: 20, gap: 8 } });
