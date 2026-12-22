import { StyleSheet } from 'react-native';
import { useTranslation } from 'react-i18next';
import { PAGES } from '@/content/seed';
import { useLocalized } from '@/i18n';
import { openDgis, openInstagram } from '@/lib/links';
import { useTheme } from '@/theme';
import { PrimaryButton } from '@/ui/Buttons';
import { Card, LinkRow, SectionLabel } from '@/ui/Card';
import { Screen } from '@/ui/Screen';
import { Text } from '@/ui/Text';

export default function ThanksScreen() {
  const theme = useTheme();
  const { t } = useTranslation();
  const loc = useLocalized();
  const page = PAGES.thanks;
  return (
    <Screen title={t('thanks.title')}>
      <Card kind="burgundy" style={styles.gap}>
        <Text variant="section" color={theme.onBurgundyAccent}>
          {loc(page.overline)}
        </Text>
        <Text variant="header" size={25} color={theme.onBurgundy}>
          {loc(page.title)}
        </Text>
        <Text color={theme.onBurgundy}>{loc(page.text)}</Text>
      </Card>
      <Card kind="highlight" style={styles.review}>
        <Text variant="title">{loc(page.reviewTitle)}</Text>
        <PrimaryButton title={t('thanks.review')} onPress={() => void openDgis()} />
        <Text color={theme.textSecondary}>{loc(page.reviewText)}</Text>
      </Card>
      <SectionLabel>{loc(page.shareTitle)}</SectionLabel>
      <LinkRow role="link" title={loc(page.instagramTitle)} subtitle={loc(page.instagramText)} onPress={() => void openInstagram()} />
    </Screen>
  );
}

const styles = StyleSheet.create({ gap: { gap: 8 }, review: { marginTop: 20, gap: 16 } });
