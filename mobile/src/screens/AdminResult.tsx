import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Check } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { aqtauDate, aqtauTime, formatDate } from '@shared/dates';
import { formatMoney, formatOrderNumber } from '@shared/format';
import type { AdminTicketItem, LookupResponse } from '@shared/types';
import { useLocalized } from '@/i18n';
import { useTheme } from '@/theme';
import { Badge } from '@/ui/Badge';
import { OutlineButton } from '@/ui/Buttons';
import { Card, Divider } from '@/ui/Card';
import { Text } from '@/ui/Text';
import { DocumentViewer } from './DocumentViewer';

interface Props {
  response: LookupResponse;
  /** Время погашения: полоса становится «Вход открыт». */
  openedAt: string | null;
  confirmingId: number | null;
  onConfirm: (documentId: number) => void;
}

export function AdminResult({ response: { result, ticket }, openedAt, confirmingId, onConfirm }: Props) {
  const theme = useTheme();
  const { t } = useTranslation();
  const loc = useLocalized();
  const [scanId, setScanId] = useState<number | null>(null);

  const titles: Record<LookupResponse['result'], string> = {
    valid: t('admin.valid'),
    already_used: t('admin.used'),
    not_found: t('admin.notFound'),
    invalid: t('admin.invalid'),
    wrong_date: t('admin.wrongDate', { date: ticket === null ? '' : formatDate(ticket.visitDate) }),
  };
  const valid = result === 'valid';
  const opened = openedAt !== null;

  const itemInfo = (item: AdminTicketItem): { text: string; accent: boolean } => {
    if (item.requiresDocument) return { text: t('admin.check'), accent: true };
    if (item.attraction === null || item.durationMin === null) return { text: '', accent: false };
    return { text: t(item.attraction === 'HOUSE' ? 'admin.house' : 'admin.tunnel', { min: item.durationMin }), accent: false };
  };

  return (
    <Card kind="highlight" padded={false} style={styles.card}>
      <View style={[styles.bar, { backgroundColor: theme.burgundy }]} accessibilityLiveRegion="assertive">
        {opened ? (
          <Check size={18} color={theme.successDot} strokeWidth={3} />
        ) : (
          <View style={[styles.dot, { backgroundColor: valid ? theme.successDot : theme.danger }]} />
        )}
        <Text font="bold" size={14} color={theme.onBurgundy} style={styles.barTitle}>
          {opened ? t('admin.opened', { time: aqtauTime(openedAt) }) : titles[result]}
        </Text>
        {ticket !== null && (
          <Text variant="mono" size={14} color={theme.onBurgundyAccent}>
            {formatOrderNumber(ticket.orderNumber)}
          </Text>
        )}
      </View>

      {ticket !== null && (
        <View style={styles.body}>
          {result === 'already_used' && ticket.redeemedAt !== null && (
            <Text font="semibold" style={styles.usedAt}>
              {t('admin.usedAt', {
                date: formatDate(aqtauDate(Date.parse(ticket.redeemedAt))),
                time: aqtauTime(ticket.redeemedAt),
              })}
            </Text>
          )}
          <View style={styles.row}>
            <View style={styles.flex}>
              <Text variant="desc" color={theme.textSecondary}>
                {t('admin.customer')}
              </Text>
              <Text variant="desc" font="semibold">
                {ticket.phoneMasked}
              </Text>
            </View>
            <View style={styles.right}>
              <Text variant="desc" color={theme.textSecondary} align="right">
                {t('admin.payment')}
              </Text>
              <Text variant="desc" font="semibold" color={theme.brassText} align="right">
                {`${ticket.paymentTitle} · ${formatDate(ticket.visitDate)}`}
              </Text>
            </View>
          </View>
          <Text font="semibold" color={ticket.paid ? theme.success : theme.brassText} style={styles.pay}>
            {t(ticket.paid ? 'admin.paid' : 'admin.unpaid', { sum: formatMoney(ticket.totalKzt) })}
          </Text>
          <Divider style={styles.divider} />
          <Text variant="section" color={theme.brassText} style={styles.contents}>
            {t('admin.contents')}
          </Text>
          {ticket.items.map((item, i) => {
            const info = itemInfo(item);
            return (
              <View key={i} style={styles.item}>
                <Text variant="desc" style={styles.flex}>{`• ${loc(item.title)} × ${item.qty}`}</Text>
                <Text variant="desc" color={info.accent ? theme.brassText : theme.textSecondary} font={info.accent ? 'medium' : 'regular'}>
                  {info.text}
                </Text>
              </View>
            );
          })}

          {valid &&
            ticket.documents.map((doc) => (
              <View key={doc.id} style={[styles.benefit, { backgroundColor: theme.inputBg, borderColor: theme.burgundyBorder }]}>
                <View style={styles.benefitHead}>
                  <Text font="bold" size={12.5} color={theme.brassText} style={[styles.flex, styles.upper]}>
                    {`${t('admin.benefit')} · ${loc(doc.title)}`}
                  </Text>
                  <Badge text={t('admin.photo')} />
                </View>
                <Text variant="small" color={theme.textSecondary}>
                  {t('admin.benefitText')}
                </Text>
                <View style={styles.benefitActions}>
                  {doc.status === 'confirmed' ? (
                    <View style={styles.confirmed}>
                      <Check size={16} color={theme.success} strokeWidth={2.5} />
                      <Text variant="desc" font="medium" color={theme.success}>
                        {t('admin.confirmed')}
                      </Text>
                    </View>
                  ) : (
                    <OutlineButton tone="brass" title={t('admin.confirm')} disabled={confirmingId !== null} onPress={() => onConfirm(doc.id)} style={styles.shrink} />
                  )}
                  <Pressable onPress={() => setScanId(doc.id)} accessibilityRole="button" accessibilityLabel={t('admin.openScan')} style={styles.scanLink}>
                    <Text variant="desc" color={theme.brassText} style={styles.underline}>
                      {t('admin.openScan')}
                    </Text>
                  </Pressable>
                </View>
              </View>
            ))}

          {valid && !opened && (
            <View style={[styles.warning, { backgroundColor: theme.inputBg }]}>
              <Text font="bold" color={theme.brassText}>
                !
              </Text>
              <Text variant="small" color={theme.textSecondary} style={styles.flex}>
                {t('admin.warning')}
              </Text>
            </View>
          )}
        </View>
      )}
      <DocumentViewer documentId={scanId} onClose={() => setScanId(null)} />
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { marginTop: 20 },
  flex: { flex: 1 },
  shrink: { flexShrink: 1 },
  upper: { textTransform: 'uppercase' },
  underline: { textDecorationLine: 'underline' },
  bar: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingVertical: 12 },
  barTitle: { flex: 1, textTransform: 'uppercase' },
  dot: { width: 10, height: 10, borderRadius: 5 },
  body: { padding: 16 },
  usedAt: { marginBottom: 12 },
  row: { flexDirection: 'row', gap: 12 },
  right: { flexShrink: 1 },
  pay: { marginTop: 12 },
  divider: { marginVertical: 12 },
  contents: { marginBottom: 6 },
  item: { flexDirection: 'row', gap: 12, paddingVertical: 3 },
  benefit: { borderRadius: 12, borderWidth: 1, padding: 12, marginTop: 14, gap: 8 },
  benefitHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  benefitActions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  confirmed: { flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 1 },
  scanLink: { minHeight: 44, justifyContent: 'center' },
  warning: { borderRadius: 10, padding: 12, marginTop: 14, flexDirection: 'row', gap: 12 },
});
