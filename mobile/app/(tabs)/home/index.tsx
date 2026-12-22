import { StyleSheet, View, useWindowDimensions } from 'react-native';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { ArrowUpRight } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { IMAGES, type ImageKey } from '@/content/images';
import { PADDING, useTheme } from '@/theme';
import { Divider, PlainLinkRow } from '@/ui/Card';
import { Screen } from '@/ui/Screen';
import { Press } from '@/ui/Press';
import { Text } from '@/ui/Text';

function Heading({ children }: { children: string }) {
  const { width } = useWindowDimensions();
  const size = Math.min(40, width * 0.095);
  return (
    <Text variant="header" size={size} accessibilityRole="header" style={{ lineHeight: size * 1.25, marginBottom: 10 }}>
      {children}
    </Text>
  );
}

function AttractionCard({ image, title, text, onPress }: { image: ImageKey; title: string; text: string; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Press
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={title}
      style={[
        styles.attraction,
        { backgroundColor: theme.card, borderColor: theme.burgundyBorder },
      ]}
    >
      <Image source={IMAGES[image]} style={styles.attractionPhoto} contentFit="cover" transition={150} />
      <View style={styles.attractionText}>
        <Text variant="desc" font="semibold">
          {title}
        </Text>
        <Text variant="small" color={theme.textSecondary}>
          {text}
        </Text>
      </View>
    </Press>
  );
}

export default function HomeScreen() {
  const theme = useTheme();
  const { t } = useTranslation();
  const { width } = useWindowDimensions();
  // «ПЕРЕВЁРНУТЫЙ» должно целиком помещаться в строку на любом телефоне.
  // Ширина слова в Oswald Bold — 6,71 кегля (замерено по шрифту); берём с запасом, а adjustsFontSizeToFit
  // страхует экраны с крупным системным шрифтом.
  const heroSize = Math.min(58, (width - PADDING * 2) / 7.3);

  return (
    <Screen padded={false}>
      <View style={styles.block}>
        <View accessible accessibilityRole="header" accessibilityLabel={t('brand')}>
          {t('home.title')
            .split('\n')
            .map((line) => (
              <Text
                key={line}
                variant="header"
                size={heroSize}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.7}
                maxFontSizeMultiplier={1}
                style={[styles.hero, { lineHeight: heroSize * 1.12 }]}
              >
                {line}
              </Text>
            ))}
        </View>
        <Text color={theme.textSecondary} style={styles.subtitle}>
          {t('home.subtitle')}
        </Text>
      </View>

      <Image
        source={IMAGES.house_day_hero}
        style={{ width, height: (width * 975) / 1600 }}
        contentFit="cover"
        transition={150}
        accessibilityLabel={t('brand')}
      />

      <View style={styles.block}>
        <Divider style={styles.dividerTop} />
        <Heading>{t('home.attractions')}</Heading>
        <View style={styles.attractions}>
          <AttractionCard
            image="attraction_house_card"
            title={t('home.house')}
            text={t('home.houseText')}
            onPress={() => router.push('/home/house')}
          />
          <AttractionCard
            image="tunnel"
            title={t('home.tunnel')}
            text={t('home.tunnelText')}
            onPress={() => router.push('/home/tunnel')}
          />
        </View>

        <View style={[styles.tickets, { backgroundColor: theme.brass }]}>
          <Text variant="header" size={34} color={theme.onBrass}>
            {t('home.tickets')}
          </Text>
          <View style={[styles.dashed, { borderColor: theme.onBrass }]} />
          <Text color={theme.onBrass}>{t('home.ticketsText')}</Text>
          <Press
            onPress={() => router.navigate('/tickets')}
            accessibilityRole="button"
            accessibilityLabel={t('home.choose')}
            style={[styles.choose, { backgroundColor: theme.darkButton }]}
          >
            <Text variant="desc" font="semibold" color={theme.onDarkButton} style={styles.flex}>
              {t('home.choose')}
            </Text>
            <ArrowUpRight size={20} color={theme.onDarkButton} strokeWidth={2} />
          </Press>
        </View>

        <Heading>{t('home.events')}</Heading>
        <View style={[styles.list, { backgroundColor: theme.card, borderColor: theme.burgundyBorder }]}>
          <PlainLinkRow
            external
            title={t('home.posters')}
            subtitle={t('home.postersText')}
            onPress={() => router.push({ pathname: '/home/faq', params: { scrollTo: 'contacts' } })}
          />
          <Divider />
          <PlainLinkRow
            external
            title={t('home.guide')}
            subtitle={t('home.guideText')}
            onPress={() => router.navigate('/guide')}
          />
        </View>

        <Divider style={styles.dividerRules} />
        <Heading>{t('home.rules')}</Heading>
        {(['home.rule1', 'home.rule2'] as const).map((key, i) => (
          <View key={key} style={styles.rule}>
            <Text font="semibold" size={13} color={theme.brassText} style={styles.ruleNumber}>
              {i + 1}
            </Text>
            <Text color={theme.textSecondary} style={styles.flex}>
              {t(key)}
            </Text>
          </View>
        ))}
        <Press
          onPress={() => router.push('/home/faq')}
          accessibilityRole="button"
          accessibilityLabel={t('home.allRules')}
          style={[styles.allRules, { borderColor: theme.burgundyBorder }]}
        >
          <Text variant="desc" font="semibold" style={styles.flex}>
            {t('home.allRules')}
          </Text>
          <ArrowUpRight size={20} color={theme.brassText} strokeWidth={2} />
        </Press>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  block: { paddingHorizontal: PADDING },
  hero: { letterSpacing: 0 },
  subtitle: { marginTop: 8, marginBottom: 20, fontSize: 16, lineHeight: 23 },
  dividerTop: { marginTop: 18, marginBottom: 14 },
  dividerRules: { marginTop: 26, marginBottom: 14 },
  attractions: { flexDirection: 'row', gap: 10 },
  attraction: { flex: 1, borderRadius: 6, borderWidth: 1, overflow: 'hidden' },
  attractionPhoto: { width: '100%', height: 124 },
  attractionText: { padding: 12, gap: 5 },
  tickets: { borderRadius: 6, padding: 16, marginTop: 28, marginBottom: 32 },
  dashed: { borderTopWidth: 1, borderStyle: 'dashed', opacity: 0.35, marginTop: 8, marginBottom: 14 },
  choose: { marginTop: 32, minHeight: 46, borderRadius: 4, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center' },
  list: { borderRadius: 6, borderWidth: 1, paddingHorizontal: 14 },
  rule: { flexDirection: 'row', gap: 10, marginBottom: 8 },
  ruleNumber: { width: 10, lineHeight: 22 },
  allRules: { marginTop: 8, minHeight: 46, borderRadius: 4, borderWidth: 1, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center' },
});
