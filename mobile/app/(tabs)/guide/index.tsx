import { StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { ArrowRight } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { useLocalized } from '@/i18n';
import { useContent } from '@/store/content';
import { useTheme } from '@/theme';
import { Card, PressCard } from '@/ui/Card';
import { Screen } from '@/ui/Screen';
import { RichText, Text } from '@/ui/Text';

export default function GuideScreen() {
  const theme = useTheme();
  const { t } = useTranslation();
  const loc = useLocalized();
  const { locations, settings, lastRoom } = useContent();
  const current = lastRoom ?? locations[0]?.code;

  return (
    <Screen title={t('guide.title')}>
      <Card kind="burgundy" style={styles.legend}>
        <Text variant="section" color={theme.onBurgundyAccent}>
          {t('guide.legend')}
        </Text>
        <RichText color={theme.onBurgundy}>{loc(settings.legend)}</RichText>
      </Card>
      {locations.map((room) => {
        const active = room.code === current;
        return (
          <PressCard
            key={room.code}
            kind={active ? 'highlight' : 'plain'}
            label={loc(room.title)}
            onPress={() => router.push({ pathname: '/guide/[room]', params: { room: room.code } })}
            style={styles.card}
          >
            <View style={styles.row}>
              <View
                style={[
                  styles.number,
                  { backgroundColor: active ? theme.brass : theme.burgundy, borderColor: active ? theme.brass : theme.burgundyBorder },
                ]}
              >
                <Text variant="cta" size={18} color={active ? theme.onBrass : theme.onBurgundyAccent}>
                  {String(room.sort).padStart(2, '0')}
                </Text>
              </View>
              <View style={styles.text}>
                <Text variant="title" size={18}>
                  {loc(room.title)}
                </Text>
                <RichText variant="desc" color={theme.textSecondary}>
                  {loc(room.short)}
                </RichText>
              </View>
              <ArrowRight size={20} color={theme.brassText} strokeWidth={2} style={styles.arrow} />
            </View>
          </PressCard>
        );
      })}
    </Screen>
  );
}

const styles = StyleSheet.create({
  legend: { gap: 8, marginBottom: 20 },
  card: { marginBottom: 12, minHeight: 104 },
  row: { flexDirection: 'row', gap: 12 },
  number: { width: 44, height: 44, borderRadius: 10, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1, gap: 4 },
  arrow: { marginTop: 4 },
});
