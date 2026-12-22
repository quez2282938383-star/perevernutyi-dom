import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { useMutation } from '@tanstack/react-query';
import { router } from 'expo-router';
import { Check, Plus } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import Animated, { FadeIn, ZoomIn } from 'react-native-reanimated';
import { canIncrement, normalizeCart } from '@shared/cart';
import { formatMoney } from '@shared/format';
import type { PaymentCode, Tariff } from '@shared/types';
import { PAYMENT_TITLES } from '@/content/seed';
import { useLocalized } from '@/i18n';
import { toFailure } from '@/api/client';
import { checkout } from '@/lib/checkout';
import { haptic } from '@/lib/haptics';
import { setupNotifications } from '@/lib/notify';
import { useErrorText } from '@/lib/useErrorText';
import { BenefitDocuments } from '@/screens/BenefitDocuments';
import { VisitDates, useOpenDates } from '@/screens/VisitDates';
import { useAuth } from '@/store/auth';
import { useCart } from '@/store/cart';
import { useContent } from '@/store/content';
import { useTickets } from '@/store/tickets';
import { useTheme } from '@/theme';
import { Badge } from '@/ui/Badge';
import { Chip, OutlineButton, PrimaryButton, Stepper } from '@/ui/Buttons';
import { PressCard, SectionLabel, useCardStyle } from '@/ui/Card';
import { ErrorBanner } from '@/ui/Field';
import { Press } from '@/ui/Press';
import { Screen } from '@/ui/Screen';
import { RichText, Text } from '@/ui/Text';

const PAYMENTS: readonly PaymentCode[] = ['KASPI_QR', 'HALYK_QR', 'CARD_FORTE'];

function TariffCard({ tariff }: { tariff: Tariff }) {
  const theme = useTheme();
  const { t } = useTranslation();
  const loc = useLocalized();
  const quantities = useCart((s) => s.quantities);
  const step = useCart((s) => s.step);
  const qty = quantities[tariff.code] ?? 0;
  const canAdd = canIncrement(quantities, tariff);
  const card = useCardStyle(qty > 0 ? 'highlight' : 'plain');
  const isPhoto = tariff.group === 'PHOTO';
  const title = loc(tariff.title);
  const suffix = tariff.priceSuffix === null ? '' : loc(tariff.priceSuffix);

  return (
    // Невыбранный билет добавляется нажатием на карточку, а выбранный выделяется обводкой.
    <Press
      onPress={() => {
        haptic.light();
        step(tariff, 1);
      }}
      disabled={qty > 0 || !canAdd}
      // Для экранного диктора кнопками остаются «+» и «−».
      accessible={false}
      style={[styles.tariff, card]}
    >
      <View style={styles.tariffRow}>
        <View style={styles.flex}>
          <View style={styles.titleRow}>
            <Text variant="title" {...(isPhoto ? { font: 'medium', size: 16 } : {})} style={styles.shrink}>
              {title}
            </Text>
            {tariff.badge !== null && <Badge text={loc(tariff.badge)} />}
          </View>
          {tariff.subtitle !== null && (
            <Text variant="desc" color={theme.textSecondary}>
              {loc(tariff.subtitle)}
            </Text>
          )}
          <Text variant="price" size={suffix === '' ? (isPhoto ? 17 : 20) : 14} color={theme.brassText} style={styles.price}>
            {formatMoney(tariff.price) + suffix}
          </Text>
        </View>
        {isPhoto && qty === 0 ? (
          <OutlineButton
            title={t('tickets.add')}
            icon={<Plus size={16} color={theme.brassText} strokeWidth={2.5} />}
            onPress={() => {
              haptic.light();
              step(tariff, 1);
            }}
          />
        ) : (
          <Stepper
            value={qty}
            canAdd={canAdd}
            onStep={(direction) => step(tariff, direction)}
            moreLabel={t('tickets.more', { name: title })}
            lessLabel={t('tickets.less', { name: title })}
          />
        )}
      </View>
      {tariff.requiresDocument && qty > 0 && (
        <Animated.View entering={FadeIn.duration(200)}>
          <BenefitDocuments />
        </Animated.View>
      )}
    </Press>
  );
}

export default function TicketsScreen() {
  const theme = useTheme();
  const { t } = useTranslation();
  const errorText = useErrorText();
  const tariffs = useContent((s) => s.tariffs);
  const { user, hasSession } = useAuth();
  const { quantities, documents, rulesAccepted, toggleRules, visitDate, setVisitDate, payment, setPayment, reset } = useCart();

  const cart = useMemo(() => normalizeCart(quantities, tariffs), [quantities, tariffs]);
  const dates = useOpenDates();
  // Без выбора предлагаем ближайший день, на который ещё можно прийти.
  const date = visitDate !== null && dates.includes(visitDate) ? visitDate : (dates[0] ?? null);

  const reason =
    cart.problem !== null
      ? t('tickets.needTicket')
      : !rulesAccepted
        ? t('tickets.needRules')
        : documents.some((d) => d.localUri === null)
          ? t('tickets.needDocument')
          : date === null
            ? t('tickets.noDates')
            : null;

  const order = useMutation({
    mutationFn: checkout,
    onSuccess: (ticket) => {
      haptic.success();
      reset();
      useTickets.getState().select(ticket.id);
      void setupNotifications(true);
      router.navigate('/qr');
    },
    onError: (error) => {
      haptic.error();
      if (toFailure(error).code === 'UNAUTHORIZED') router.push('/auth/login');
    },
  });

  const submit = () => {
    if (user === null || !hasSession) router.push('/auth/login');
    else if (date !== null) order.mutate({ visitDate: date, expectedTotal: cart.total });
  };

  return (
    <Screen title={t('tickets.title')}>
      <SectionLabel style={styles.firstLabel}>{t('tickets.choose')}</SectionLabel>
      {tariffs.filter((x) => x.group === 'TICKETS').map((x) => <TariffCard key={x.code} tariff={x} />)}

      <SectionLabel>{t('tickets.photo')}</SectionLabel>
      {tariffs.filter((x) => x.group === 'PHOTO').map((x) => <TariffCard key={x.code} tariff={x} />)}

      <SectionLabel>{t('tickets.rules')}</SectionLabel>
      <PressCard kind="burgundy" role="checkbox" checked={rulesAccepted} label={t('tickets.rules')} onPress={toggleRules}>
        <View style={styles.rules}>
          <View
            style={[
              styles.checkbox,
              rulesAccepted ? { backgroundColor: theme.brass, borderColor: theme.brass } : { borderColor: theme.onBurgundyAccent },
            ]}
          >
            {rulesAccepted && (
              <Animated.View entering={ZoomIn.duration(140)}>
                <Check size={22} color={theme.onBrass} strokeWidth={3} />
              </Animated.View>
            )}
          </View>
          <RichText variant="desc" color={theme.onBurgundy} boldColor={theme.onBurgundyAccent} style={styles.flex}>
            {t('tickets.rulesText')}
          </RichText>
        </View>
      </PressCard>

      <SectionLabel>{t('tickets.date')}</SectionLabel>
      <VisitDates value={date} onChange={setVisitDate} />

      <SectionLabel>{t('tickets.payment')}</SectionLabel>
      <View style={styles.payments} accessibilityRole="radiogroup">
        {PAYMENTS.map((code) => (
          <Chip
            key={code}
            label={code === 'CARD_FORTE' ? t('tickets.card') : PAYMENT_TITLES[code]}
            selected={payment === code}
            onPress={() => setPayment(code)}
            style={styles.payment}
          />
        ))}
      </View>

      <Text variant="small" color={theme.textSecondary} style={styles.payHint}>
        {t('tickets.payHint')}
      </Text>

      <View style={styles.submit}>
        {order.isError && <ErrorBanner text={errorText(order.error)} />}
        {reason !== null && (
          <Text variant="small" color={theme.textSecondary} accessibilityLiveRegion="polite">
            {reason}
          </Text>
        )}
        <PrimaryButton
          title={order.isPending ? t('tickets.submitting') : t('tickets.submit')}
          value={formatMoney(cart.total)}
          disabled={reason !== null}
          loading={order.isPending}
          onPress={submit}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  shrink: { flexShrink: 1 },
  firstLabel: { marginTop: 4 },
  tariff: { marginBottom: 12, borderRadius: 16, borderWidth: 1, padding: 16 },
  tariffRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  titleRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 2 },
  price: { marginTop: 5 },
  rules: { flexDirection: 'row', gap: 14 },
  checkbox: { width: 32, height: 32, borderRadius: 8, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  payments: { flexDirection: 'row', gap: 8 },
  payment: { flex: 1, paddingHorizontal: 6 },
  payHint: { marginTop: 10 },
  submit: { marginTop: 24, gap: 10 },
});
