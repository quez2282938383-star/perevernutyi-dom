import { useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import { useMutation } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import Animated, { FadeIn } from 'react-native-reanimated';
import { canChangeVisit, formatDate } from '@shared/dates';
import type { TicketDto } from '@shared/types';
import { api } from '@/api';
import { haptic } from '@/lib/haptics';
import { useErrorText } from '@/lib/useErrorText';
import { useTickets } from '@/store/tickets';
import { useTheme } from '@/theme';
import { OutlineButton, PrimaryButton } from '@/ui/Buttons';
import { Card } from '@/ui/Card';
import { ErrorBanner } from '@/ui/Field';
import { Text } from '@/ui/Text';
import { VisitDates } from './VisitDates';

/** Перенос и отмена билета: доступны до конца дня накануне визита. */
export function TicketChange({ ticket }: { ticket: TicketDto }) {
  const theme = useTheme();
  const { t } = useTranslation();
  const errorText = useErrorText();
  const put = useTickets((s) => s.put);
  const [choosing, setChoosing] = useState(false);
  const [date, setDate] = useState<string | null>(null);

  const change = useMutation({
    mutationFn: async (visitDate: string | null) =>
      put(await (visitDate === null ? api.cancelTicket(ticket.id) : api.rescheduleTicket(ticket.id, visitDate))),
    onSuccess: () => {
      haptic.success();
      setChoosing(false);
      setDate(null);
    },
    onError: haptic.error,
  });

  if (ticket.status !== 'active') return null;
  if (!canChangeVisit(ticket.visitDate)) {
    return (
      <Text variant="small" color={theme.textSecondary} align="center" style={styles.late}>
        {t('qr.changeLate')}
      </Text>
    );
  }
  const askCancel = () =>
    Alert.alert(t('qr.cancelAsk'), t('qr.cancelAskText'), [
      { text: t('qr.cancelKeep'), style: 'cancel' },
      { text: t('qr.cancelYes'), style: 'destructive', onPress: () => change.mutate(null) },
    ]);

  return (
    <Card style={styles.card}>
      <Text variant="section" color={theme.brassText}>
        {t('qr.change')}
      </Text>
      <View style={styles.buttons}>
        <OutlineButton title={t('qr.move')} disabled={change.isPending} onPress={() => setChoosing(!choosing)} style={styles.button} />
        {!ticket.paid && <OutlineButton title={t('qr.cancel')} disabled={change.isPending} onPress={askCancel} style={styles.button} />}
      </View>
      {choosing && (
        <Animated.View entering={FadeIn.duration(180)} style={styles.dates}>
          <VisitDates value={date} onChange={setDate} except={ticket.visitDate} />
          <PrimaryButton
            title={date === null ? t('qr.moveChoose') : t('qr.moveTo', { date: formatDate(date) })}
            icon="check"
            disabled={date === null}
            loading={change.isPending}
            onPress={() => {
              if (date !== null) change.mutate(date);
            }}
          />
        </Animated.View>
      )}
      {change.isError && <ErrorBanner text={errorText(change.error)} />}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { marginTop: 16 },
  buttons: { flexDirection: 'row', gap: 10, marginTop: 12 },
  button: { flex: 1 },
  dates: { gap: 14, marginTop: 14 },
  late: { marginTop: 16, paddingHorizontal: 12 },
});
