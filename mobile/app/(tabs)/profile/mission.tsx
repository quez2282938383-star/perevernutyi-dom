import { StyleSheet } from 'react-native';
import { useTranslation } from 'react-i18next';
import { PAGES } from '@/content/seed';
import { useLocalized } from '@/i18n';
import { useTheme } from '@/theme';
import { Card, SectionLabel } from '@/ui/Card';
import { Screen } from '@/ui/Screen';
import { Text } from '@/ui/Text';

export default function MissionScreen() {
  const theme = useTheme();
  const { t } = useTranslation();
  const loc = useLocalized();
  const page = PAGES.mission;
  return (
    <Screen title={t('mission.title')}>
      <Card kind="burgundy" style={styles.gap}>
        <Text variant="section" color={theme.onBurgundyAccent}>
          {loc(page.overline)}
        </Text>
        <Text variant="header" size={25} color={theme.onBurgundy}>
          {loc(page.title)}
        </Text>
        <Text color={theme.onBurgundy}>{loc(page.text)}</Text>
      </Card>
      <SectionLabel>{loc(page.pillarsTitle)}</SectionLabel>
      {page.pillars.map((pillar) => (
        <Card key={pillar.title.ru} style={[styles.gap, styles.pillar]}>
          <Text variant="title">{loc(pillar.title)}</Text>
          <Text color={theme.textSecondary}>{loc(pillar.text)}</Text>
        </Card>
      ))}
      <Card style={styles.gap}>
        <Text variant="section" color={theme.brassText}>
          {loc(page.whyTitle)}
        </Text>
        <Text>{loc(page.whyText)}</Text>
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({ gap: { gap: 8 }, pillar: { marginBottom: 12 } });
