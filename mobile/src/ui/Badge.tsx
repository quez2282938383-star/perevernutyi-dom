import { StyleSheet, View } from 'react-native';
import { useTheme } from '@/theme';
import { Text } from './Text';

export function Badge({ text, tone = 'burgundy' }: { text: string; tone?: 'burgundy' | 'brass' }) {
  const theme = useTheme();
  const colors =
    tone === 'brass'
      ? { bg: theme.brass, border: theme.brass, text: theme.onBrass }
      : { bg: theme.burgundy, border: theme.burgundyBorder, text: theme.onBurgundy };
  return (
    <View style={[styles.badge, { backgroundColor: colors.bg, borderColor: colors.border }]}>
      <Text font="bold" size={11} color={colors.text}>
        {text}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: { borderRadius: 5, borderWidth: 1, paddingHorizontal: 7, paddingVertical: 2, alignSelf: 'center' },
});
