import { useEffect, useRef, useState } from 'react';
import { Alert, Keyboard, Linking, StyleSheet, TextInput, View } from 'react-native';
import { useMutation } from '@tanstack/react-query';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { useIsFocused } from 'expo-router';
import { Scan } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { formatCode, formatMoney, formatOrderNumber } from '@shared/format';
import type { LookupResponse } from '@shared/types';
import { api } from '@/api';
import { toFailure } from '@/api/client';
import { haptic } from '@/lib/haptics';
import { setupNotifications } from '@/lib/notify';
import { useErrorText } from '@/lib/useErrorText';
import { FONTS, useTheme } from '@/theme';
import { OutlineButton, PrimaryButton, SegmentedControl } from '@/ui/Buttons';
import { Card } from '@/ui/Card';
import { ErrorBanner } from '@/ui/Field';
import { Screen } from '@/ui/Screen';
import { Skeleton } from '@/ui/Skeleton';
import { Text } from '@/ui/Text';
import { AdminResult } from './AdminResult';
import { ScanFrame } from './ScanFrame';

type Mode = 'qr' | 'code';
type Query = { qrToken: string } | { code: string };

const SAME_QR_MS = 2000;
const RESET_MS = 3000;

function CameraArea({ onScan }: { onScan: (data: string) => void }) {
  const { t } = useTranslation();
  const focused = useIsFocused();
  const [permission, requestPermission] = useCameraPermissions();

  // Первый запрос показываем сразу: кассиру камера нужна для работы.
  const shouldAsk = focused && permission !== null && !permission.granted && permission.canAskAgain;
  const asked = useRef(false);
  useEffect(() => {
    if (!shouldAsk || asked.current) return;
    asked.current = true;
    void requestPermission();
  }, [shouldAsk, requestPermission]);

  const granted = permission?.granted === true;
  if (permission !== null && !granted) {
    return (
      <View style={styles.denied}>
        <Text variant="desc" color="rgba(251,246,238,0.7)" align="center">
          {t('admin.denied')}
        </Text>
        {permission.canAskAgain ? (
          <OutlineButton tone="brass" title={t('admin.allow')} onPress={() => void requestPermission()} />
        ) : (
          <OutlineButton tone="brass" title={t('admin.settings')} onPress={() => void Linking.openSettings()} />
        )}
      </View>
    );
  }
  return (
    <ScanFrame active={granted && focused}>
      {granted && focused && (
        <CameraView
          style={StyleSheet.absoluteFill}
          facing="back"
          barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
          onBarcodeScanned={({ data }) => onScan(data)}
        />
      )}
      <Text variant="small" color="rgba(251,246,238,0.8)" align="center" style={styles.aim}>
        {t('admin.aim')}
      </Text>
    </ScanFrame>
  );
}

export function CashierScanner() {
  const theme = useTheme();
  const { t } = useTranslation();
  const errorText = useErrorText();
  const [mode, setMode] = useState<Mode>('qr');
  const [code, setCode] = useState('');
  const [response, setResponse] = useState<LookupResponse | null>(null);
  const [method, setMethod] = useState<Mode>('qr');
  const [openedAt, setOpenedAt] = useState<string | null>(null);
  // Кассиру уведомления о новых заказах нужны для работы.
  useEffect(() => void setupNotifications(true), []);
  const lastScan = useRef({ data: '', seenAt: 0 });

  const reset = () => {
    setResponse(null);
    setOpenedAt(null);
    setCode('');
  };

  const lookup = useMutation({
    mutationFn: (query: Query) => api.lookup(query),
    onMutate: () => {
      setResponse(null);
      setOpenedAt(null);
      confirm.reset();
      pay.reset();
      redeem.reset();
    },
    onSuccess: (data) => {
      setResponse(data);
      if (data.result === 'valid') haptic.success();
      else haptic.error();
    },
    onError: haptic.error,
  });

  const confirm = useMutation({
    mutationFn: (documentId: number) => api.confirmDocument(documentId),
    onSuccess: (_data, documentId) => {
      haptic.light();
      setResponse((current) =>
        current?.ticket == null
          ? current
          : {
              ...current,
              ticket: {
                ...current.ticket,
                documents: current.ticket.documents.map((d) => (d.id === documentId ? { ...d, status: 'confirmed' } : d)),
              },
            },
      );
    },
    onError: haptic.error,
  });

  const pay = useMutation({
    mutationFn: (ticketId: string) => api.markPaid(ticketId),
    onSuccess: () => {
      haptic.success();
      setResponse((current) => (current?.ticket == null ? current : { ...current, ticket: { ...current.ticket, paid: true } }));
    },
    onError: haptic.error,
  });

  const redeem = useMutation({
    mutationFn: (ticketId: string) => api.redeem(ticketId, method),
    onSuccess: ({ redeemedAt }) => {
      haptic.success();
      setOpenedAt(redeemedAt);
    },
    onError: (error) => {
      haptic.error();
      const failure = toFailure(error);
      // Другой кассир успел раньше: показываем это в той же карточке.
      if (failure.code === 'ALREADY_USED') {
        const redeemedAt = failure.details.redeemedAt ?? null;
        setResponse((current) =>
          current?.ticket == null ? current : { result: 'already_used', ticket: { ...current.ticket, redeemedAt } },
        );
      }
    },
  });

  useEffect(() => {
    if (openedAt === null) return;
    const id = setTimeout(reset, RESET_MS);
    return () => clearTimeout(id);
  }, [openedAt]);

  const busy = lookup.isPending || redeem.isPending || confirm.isPending || pay.isPending || openedAt !== null;

  const onScan = (data: string) => {
    const now = Date.now();
    const { data: previous, seenAt } = lastScan.current;
    // Пока тот же QR остаётся в кадре, повторно его не проверяем.
    const repeated = data === previous && now - seenAt < SAME_QR_MS;
    if (busy && !repeated) return;
    lastScan.current = { data, seenAt: now };
    if (repeated) return;
    setMethod('qr');
    lookup.mutate({ qrToken: data });
  };

  const findByCode = () => {
    Keyboard.dismiss();
    setMethod('code');
    lookup.mutate({ code });
  };

  const ticket = response?.ticket ?? null;
  const canRedeem = response?.result === 'valid' && ticket !== null && openedAt === null;
  const docsReady = ticket?.documents.every((d) => d.status === 'confirmed') ?? false;

  const askPaid = () => {
    if (ticket === null) return;
    Alert.alert(t('admin.payAsk', { sum: formatMoney(ticket.totalKzt) }), undefined, [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('admin.payYes'), onPress: () => pay.mutate(ticket.id) },
    ]);
  };

  const askRedeem = () => {
    if (ticket === null) return;
    Alert.alert(t('admin.redeemAsk', { number: formatOrderNumber(ticket.orderNumber) }), t('admin.warning'), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('admin.redeemYes'), onPress: () => redeem.mutate(ticket.id) },
    ]);
  };

  const failure = lookup.error ?? confirm.error ?? pay.error ?? (response?.result === 'already_used' ? null : redeem.error);
  const failureText = failure === null ? null : toFailure(failure).isNetwork ? t('admin.offline') : errorText(failure);

  return (
    <Screen title={t('admin.title')}>
      <SegmentedControl<Mode>
        value={mode}
        onChange={setMode}
        options={[
          { value: 'qr', label: t('admin.scanner').toUpperCase(), icon: (color) => <Scan size={18} color={color} strokeWidth={2} /> },
          { value: 'code', label: t('admin.byCode') },
        ]}
      />
      <Card style={styles.scanner}>
        {mode === 'qr' && <CameraArea onScan={onScan} />}
        <View style={[styles.codeRow, mode === 'qr' && styles.codeRowGap]}>
          <View style={[styles.codeBox, { backgroundColor: theme.inputBg, borderColor: theme.burgundyBorder }]}>
            <Text variant="desc" color={theme.textSecondary} style={styles.upper}>
              {t('admin.codeLabel')}
            </Text>
            <TextInput
              key={mode}
              autoFocus={mode === 'code'}
              value={formatCode(code)}
              onChangeText={(value) => setCode(value.replace(/\D/g, '').slice(0, 6))}
              onSubmitEditing={() => {
                if (code.length === 6) findByCode();
              }}
              keyboardType="number-pad"
              returnKeyType="done"
              placeholder="000 000"
              placeholderTextColor={theme.textMuted}
              selectionColor={theme.brass}
              accessibilityLabel={t('admin.codeLabel')}
              maxFontSizeMultiplier={1.1}
              style={[styles.codeInput, { color: theme.text }]}
            />
          </View>
          <OutlineButton tone="burgundy" title={t('admin.find').toUpperCase()} disabled={code.length !== 6 || busy} onPress={findByCode} style={styles.find} />
        </View>
      </Card>

      {failureText !== null && <ErrorBanner text={failureText} />}
      {lookup.isPending && (
        <Card style={styles.skeleton}>
          <Skeleton height={22} width="70%" />
          <Skeleton height={16} />
          <Skeleton height={16} width="85%" />
        </Card>
      )}
      {response !== null && (
        <AdminResult
          response={response}
          openedAt={openedAt}
          confirmingId={confirm.isPending ? confirm.variables : null}
          onConfirm={(id) => confirm.mutate(id)}
        />
      )}
      {canRedeem && !ticket.paid && (
        <PrimaryButton tone="burgundy" title={t('admin.pay')} value={formatMoney(ticket.totalKzt)} icon="check" loading={pay.isPending} onPress={askPaid} style={styles.redeem} />
      )}
      {canRedeem && (
        <PrimaryButton title={t('admin.redeem')} icon="check" disabled={!docsReady || !ticket.paid} loading={redeem.isPending} onPress={askRedeem} style={styles.redeem} />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  upper: { textTransform: 'uppercase' },
  scanner: { marginTop: 20 },
  aim: { position: 'absolute', bottom: 12, left: 12, right: 12 },
  denied: { minHeight: 240, borderRadius: 14, backgroundColor: '#0F0B09', alignItems: 'center', justifyContent: 'center', gap: 16, padding: 20 },
  codeRow: { flexDirection: 'row', gap: 10 },
  codeRowGap: { marginTop: 14 },
  codeBox: { flex: 1, minHeight: 52, borderRadius: 14, borderWidth: 1, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 8 },
  codeInput: { flex: 1, minWidth: 0, minHeight: 50, textAlign: 'right', fontFamily: FONTS.mono, fontSize: 20, letterSpacing: 2, paddingVertical: 0 },
  find: { minHeight: 52 },
  skeleton: { marginTop: 20, gap: 12 },
  redeem: { marginTop: 20 },
});
