import { useCallback } from 'react';
import { StyleSheet, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { router, useFocusEffect, useIsFocused } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { formatDate } from '@shared/dates';
import { formatCode, formatMoney } from '@shared/format';
import { visitTimer } from '@shared/timer';
import type { TicketDto } from '@shared/types';
import { useLocalized } from '@/i18n';
import { pickTicket, ticketToThank } from '@/lib/pickTicket';
import { syncTickets } from '@/lib/sync';
import { useNow } from '@/lib/useNow';
import { useAuth } from '@/store/auth';
import { useTickets } from '@/store/tickets';
import { useTheme } from '@/theme';
import { PrimaryButton } from '@/ui/Buttons';
import { Card, Divider } from '@/ui/Card';
import { Screen } from '@/ui/Screen';
import { Text } from '@/ui/Text';
import { TicketQr } from '@/ui/TicketQr';
import { TicketChange } from './TicketChange';

const POLL_MS = 10_000;
const KEEP_AWAKE = 'ticket';

function TimerBox({ title, minutes, ticket, now }: { title: string; minutes: number; ticket: TicketDto; now: number }) {
  const theme = useTheme();
  const { t } = useTranslation();
  const timer = visitTimer(ticket.redeemedAt, minutes, now);
  return (
    <View style={[styles.timer, { backgroundColor: theme.inputBg, borderColor: theme.cardBorder }]}>
      <Text variant="small" color={theme.textSecondary}>
        {title}
      </Text>
      <Text variant="mono" size={24} color={theme.brassText}>
        {timer.text}
      </Text>
      {timer.finished && <Text variant="small">{t('qr.timeUp')}</Text>}
    </View>
  );
}

function Perforation() {
  const theme = useTheme();
  const notch = { backgroundColor: theme.bg, borderColor: theme.brass };
  return (
    <View style={styles.perforation}>
      <View style={[styles.notch, styles.notchLeft, notch]} />
      <View style={[styles.dashes, { borderColor: theme.burgundyBorder }]} />
      <View style={[styles.notch, styles.notchRight, notch]} />
    </View>
  );
}

function TicketView({ ticket, now }: { ticket: TicketDto; now: number }) {
  const theme = useTheme();
  const { t } = useTranslation();
  const loc = useLocalized();
  const usable = ticket.status === 'active';
  return (
    <>
      <Card kind="highlight" padded={false}>
        <View style={[styles.status, { backgroundColor: theme.burgundy }]}>
          <View style={[styles.dot, { backgroundColor: usable ? theme.brass : theme.danger }]} />
          <Text font="bold" size={14} color={theme.onBurgundy} style={styles.upper} accessibilityLiveRegion="polite">
            {t(`qr.status.${ticket.status}`)}
          </Text>
        </View>
        <View style={styles.main}>
          <Text variant="desc" color={theme.textSecondary} align="center" style={styles.hint}>
            {t('qr.hint')}
          </Text>
          <Text font="semibold" color={theme.brassText} align="center" style={styles.date}>
            {t('qr.visit', { date: formatDate(ticket.visitDate) })}
          </Text>
          <TicketQr token={ticket.qrToken} label={`${t('qr.title')}, ${formatCode(ticket.code)}`} />
          <Text variant="section" color={theme.brassText} align="center" style={styles.codeLabel}>
            {t('qr.code')}
          </Text>
          <View style={[styles.code, { backgroundColor: theme.inputBg, borderColor: theme.burgundyBorder }]}>
            <Text variant="mono" style={styles.codeText} maxFontSizeMultiplier={1}>
              {formatCode(ticket.code)}
            </Text>
          </View>
        </View>
        {(ticket.houseMin !== null || ticket.tunnelMin !== null) && (
          <>
            <Perforation />
            <View style={styles.timersBlock}>
              <Text variant="section" color={theme.brassText}>
                {t('qr.timer')}
              </Text>
              <View style={styles.timers}>
                {ticket.houseMin !== null && <TimerBox title={t('qr.house')} minutes={ticket.houseMin} ticket={ticket} now={now} />}
                {ticket.tunnelMin !== null && <TimerBox title={t('qr.tunnel')} minutes={ticket.tunnelMin} ticket={ticket} now={now} />}
              </View>
            </View>
          </>
        )}
      </Card>

      <Card style={styles.contents}>
        <View style={styles.contentsHead}>
          <Text variant="section" color={theme.brassText} style={styles.flex}>
            {t('qr.contents')}
          </Text>
          <Text variant="desc" font="semibold">
            {t(ticket.paid ? 'qr.paid' : 'qr.toPay', { sum: formatMoney(ticket.totalKzt) })}
          </Text>
        </View>
        <Divider style={styles.contentsDivider} />
        {ticket.items.map((item, i) => (
          <View key={i} style={styles.item}>
            <Text variant="desc" style={styles.flex}>{`• ${loc(item.title)} × ${item.qty}`}</Text>
            <Text variant="desc" color={theme.textSecondary}>
              {formatMoney(item.unitPrice * item.qty)}
            </Text>
          </View>
        ))}
      </Card>
      <TicketChange key={ticket.id} ticket={ticket} />
    </>
  );
}

function NoTicket() {
  const theme = useTheme();
  const { t } = useTranslation();
  const isGuest = useAuth((s) => s.user === null);
  return (
    <Card kind="highlight" style={styles.empty}>
      <Text color={theme.textSecondary} align="center">
        {t('qr.empty')}
      </Text>
      <PrimaryButton title={t('tickets.submit')} onPress={() => (isGuest ? router.push('/auth/login') : router.navigate('/tickets'))} />
    </Card>
  );
}

export function VisitorTicket() {
  const { t } = useTranslation();
  const focused = useIsFocused();
  const hasSession = useAuth((s) => s.hasSession);
  const { tickets, selectedId, select, thanksShown } = useTickets();
  const running = tickets.some((x) => x.status === 'used');
  const now = useNow(focused && running);
  const ticket = pickTicket(tickets, selectedId, now);

  // Когда кассир погасит билет, статус и таймеры обновятся сами. Проверяем все билеты
  // сразу: у посетителя могут быть два активных, и погасить могут не тот, что на экране.
  const hasActive = tickets.some((x) => x.status === 'active');
  useQuery({
    queryKey: ['tickets-poll'],
    enabled: focused && hasSession && hasActive,
    refetchInterval: POLL_MS,
    queryFn: async () => {
      await syncTickets();
      return null;
    },
  });

  useFocusEffect(
    useCallback(() => {
      activateKeepAwakeAsync(KEEP_AWAKE).catch(() => undefined);
      return () => {
        deactivateKeepAwake(KEEP_AWAKE).catch(() => undefined);
        // При следующем открытии вкладки снова показываем самый важный билет.
        select(null);
      };
    }, [select]),
  );

  const finished = focused ? ticketToThank(tickets, now) : null;
  const finishedId = finished?.id ?? null;
  useFocusEffect(
    useCallback(() => {
      if (finishedId === null) return;
      void thanksShown(finishedId);
      router.push('/profile/thanks');
    }, [finishedId, thanksShown]),
  );

  return (
    <Screen title={t('qr.title')} onRefresh={() => syncTickets().catch(() => undefined)}>
      {ticket === null ? <NoTicket /> : <TicketView ticket={ticket} now={now} />}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  upper: { textTransform: 'uppercase', letterSpacing: 0.4, flexShrink: 1 },
  status: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 20, paddingVertical: 12 },
  dot: { width: 9, height: 9, borderRadius: 5 },
  main: { paddingHorizontal: 16, paddingTop: 20, paddingBottom: 22 },
  date: { marginBottom: 16 },
  hint: { marginBottom: 10, paddingHorizontal: 16 },
  codeLabel: { marginTop: 22, marginBottom: 10 },
  code: { alignSelf: 'center', borderRadius: 14, borderWidth: 1, paddingHorizontal: 18, paddingVertical: 4 },
  codeText: { fontSize: 34, lineHeight: 46, letterSpacing: 5, paddingLeft: 5 },
  perforation: { height: 30, justifyContent: 'center' },
  dashes: { borderTopWidth: 2, borderStyle: 'dashed', marginHorizontal: 24 },
  notch: { position: 'absolute', width: 30, height: 30, borderRadius: 15, borderWidth: 1 },
  notchLeft: { left: -16 },
  notchRight: { right: -16 },
  timersBlock: { padding: 16, paddingTop: 14 },
  timers: { flexDirection: 'row', gap: 10, marginTop: 12 },
  timer: { flex: 1, borderRadius: 12, borderWidth: 1, padding: 12, gap: 6 },
  contents: { marginTop: 20 },
  contentsHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  contentsDivider: { marginTop: 10, marginBottom: 8 },
  item: { flexDirection: 'row', gap: 12, paddingVertical: 3 },
  empty: { gap: 18, paddingVertical: 28 },
});
