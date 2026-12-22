import { StyleSheet, View } from 'react-native';
import type { Localized } from '@shared/types';
import { useLocalized } from '@/i18n';
import { useTheme } from '@/theme';
import { Card } from '@/ui/Card';
import { RichText, Text } from '@/ui/Text';

export function Paragraphs({ items }: { items: readonly Localized[] }) {
  const loc = useLocalized();
  return (
    <Card style={styles.paragraphs}>
      {items.map((item, i) => (
        <RichText key={i}>{loc(item)}</RichText>
      ))}
    </Card>
  );
}

export function BurgundyList({ title, text, bullets }: { title: Localized; text: Localized; bullets: readonly Localized[] }) {
  const loc = useLocalized();
  const theme = useTheme();
  return (
    <Card kind="burgundy" style={styles.burgundy}>
      <Text variant="section" color={theme.onBurgundyAccent}>
        {loc(title)}
      </Text>
      <RichText color={theme.onBurgundy} style={styles.text}>
        {loc(text)}
      </RichText>
      <View style={styles.bullets}>
        {bullets.map((item, i) => (
          <RichText key={i} variant="desc" color={theme.onBurgundy}>{`• ${loc(item)}`}</RichText>
        ))}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  paragraphs: { gap: 12 },
  burgundy: { marginTop: 20 },
  text: { marginTop: 10 },
  bullets: { marginTop: 14, gap: 8 },
});
