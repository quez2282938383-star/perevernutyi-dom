import { StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { ArrowRight } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { formatDate } from '@shared/dates';
import { formatCode, formatMoney, formatOrderNumber } from '@shared/format';
import type { TicketDto } from '@shared/types';
import { useLocalized } from '@/i18n';
import { haptic } from '@/lib/haptics';
import { syncTickets } from '@/lib/sync';
import { useTickets } from '@/store/tickets';
import { useTheme } from '@/theme';
import { Badge } from '@/ui/Badge';
import { OutlineButton, PrimaryButton } from '@/ui/Buttons';
import { Card, Divider, PressCard, SectionLabel } from '@/ui/Card';
import { Screen } from '@/ui/Screen';
import { Text } from '@/ui/Text';

function useContents(): (ticket: TicketDto) => string {
  const loc = useLocalized();
  return (ticket) => ticket.items.map((i) => `${loc(i.title)} × ${i.qty}`).join(' • ');
}

function ActiveTicket({ ticket }: { ticket: TicketDto }) {
  const theme = useTheme();
  const { t } = useTranslation();
  const contents = useContents();
  return (
    <Card kind="highlight" style={styles.active}>
      <View style={styles.row}>
        <Badge tone="brass" text={t('history.active').toUpperCase()} />
        <Text font="semibold">{formatOrderNumber(ticket.orderNumber)}</Text>
      </View>
      <View style={[styles.pass, { backgroundColor: theme.inputBg, borderColor: theme.cardBorder }]}>
        <View style={styles.flex}>
          <Text size={11} color={theme.textSecondary} style={styles.upper}>
            {t('history.code')}
          </Text>
          <Text variant="mono" size={22} color={theme.brassText} style={styles.code}>
            {formatCode(ticket.code)}
          </Text>
        </View>
        <View>
          <Text size={11} color={theme.textSecondary} align="right" style={styles.upper}>
            {t('history.date')}
          </Text>
          <Text font="semibold" align="right">
            {formatDate(ticket.visitDate)}
          </Text>
        </View>
      </View>
      <Text variant="desc">{`• ${contents(ticket)}`}</Text>
      <Divider />
      <View style={styles.row}>
        <Text variant="cta" color={theme.brassText} style={styles.flex}>
          {formatMoney(ticket.totalKzt)}
          {!ticket.paid && <Text variant="small" color={theme.textSecondary}>{`  ${t('history.unpaid')}`}</Text>}
        </Text>
        <OutlineButton
          tone="brass"
          title={t('history.open').toUpperCase()}
          icon={<ArrowRight size={16} color={theme.onBrass} strokeWidth={2.5} />}
          style={styles.open}
          onPress={() => {
            haptic.light();
            useTickets.getState().select(ticket.id);
            router.navigate('/qr');
          }}
        />
      </View>
    </Card>
  );
}

function PastTicket({ ticket }: { ticket: TicketDto }) {
  const theme = useTheme();
  const { t } = useTranslation();
  const contents = useContents();
  const number = formatOrderNumber(ticket.orderNumber);
  return (
    <PressCard
      label={`${number}, ${formatDate(ticket.visitDate)}`}
      // «Спасибо за визит» — только если визит был.
      onPress={() => {
        if (ticket.status === 'used') router.push('/profile/thanks');
      }}
      style={styles.past}
    >
      <View style={styles.pastBody}>
        <View style={styles.row}>
          <Text font="semibold" style={styles.flex}>
            {number}
          </Text>
          <Text variant="desc" color={theme.textSecondary}>
            {formatDate(ticket.visitDate)}
          </Text>
        </View>
        <Text variant="desc" color={theme.textSecondary}>
          {contents(ticket)}
        </Text>
        <View style={styles.row}>
          <Text font="bold" color={theme.brassText} style={styles.flex}>
            {formatMoney(ticket.totalKzt)}
          </Text>
          {ticket.status !== 'used' && (
            <Text variant="desc" color={theme.textSecondary}>
              {t(ticket.status === 'cancelled' ? 'history.cancelled' : 'history.expired')}
            </Text>
          )}
        </View>
      </View>
    </PressCard>
  );
}

export default function HistoryScreen() {
  const theme = useTheme();
  const { t } = useTranslation();
  const tickets = useTickets((s) => s.tickets);
  const active = tickets.filter((x) => x.status === 'active').sort((a, b) => a.visitDate.localeCompare(b.visitDate));
  const past = tickets.filter((x) => x.status !== 'active');

  return (
    <Screen title={t('history.title')} onRefresh={() => syncTickets().catch(() => undefined)}>
      {active.map((ticket) => (
        <ActiveTicket key={ticket.id} ticket={ticket} />
      ))}
      {past.length > 0 && <SectionLabel style={active.length === 0 && styles.firstLabel}>{t('history.past')}</SectionLabel>}
      {past.map((ticket) => (
        <PastTicket key={ticket.id} ticket={ticket} />
      ))}
      {tickets.length === 0 && (
        <Text color={theme.textSecondary} align="center" style={styles.empty}>
          {t('history.empty')}
        </Text>
      )}
      <PrimaryButton tone="burgundy" title={t('history.new')} onPress={() => router.navigate('/tickets')} style={styles.new} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  upper: { textTransform: 'uppercase' },
  active: { gap: 12, marginBottom: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  pass: { flexDirection: 'row', alignItems: 'center', borderRadius: 12, borderWidth: 1, padding: 14, gap: 10 },
  code: { letterSpacing: 2, marginTop: 2 },
  open: { flexDirection: 'row-reverse' },
  past: { marginBottom: 12 },
  pastBody: { gap: 8 },
  firstLabel: { marginTop: 4 },
  empty: { marginVertical: 32 },
  new: { marginTop: 8 },
});
