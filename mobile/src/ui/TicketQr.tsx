import { StyleSheet, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { useTheme } from '@/theme';

const SIZE = 260;
const FRAME = 14;
const LOGO = Math.round(SIZE * 0.18);

/** QR рисуется на телефоне из сохранённого токена, поэтому работает без сети. */
export function TicketQr({ token, label }: { token: string; label: string }) {
  const theme = useTheme();
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={label} style={[styles.frame, { backgroundColor: theme.qrBg, borderColor: theme.brass }]}>
      <QRCode value={token} size={SIZE - FRAME * 2} ecl="H" color={theme.qrFg} backgroundColor={theme.qrBg} />
      <View style={[styles.logo, { backgroundColor: theme.burgundy, borderColor: theme.qrBg }]}>
        <View style={[styles.dot, { backgroundColor: theme.brass }]} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { width: SIZE, height: SIZE, borderRadius: 18, borderWidth: 2, alignItems: 'center', justifyContent: 'center', alignSelf: 'center' },
  logo: { position: 'absolute', width: LOGO, height: LOGO, borderRadius: 10, borderWidth: 4, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 16, height: 16, borderRadius: 8 },
});
