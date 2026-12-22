import { useRef, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View, type ScrollViewInstance } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { Search } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { displayPhone } from '@shared/format';
import { matchesSearch } from '@shared/richText';
import { useLocalized } from '@/i18n';
import { openDgis, openInstagram, openPhone } from '@/lib/links';
import { useContent } from '@/store/content';
import { FONTS, useTheme } from '@/theme';
import { OutlineButton } from '@/ui/Buttons';
import { Card, Divider, SectionLabel } from '@/ui/Card';
import { Screen } from '@/ui/Screen';
import { RichText, Text } from '@/ui/Text';

export default function FaqScreen() {
  const theme = useTheme();
  const { t } = useTranslation();
  const loc = useLocalized();
  const { faq, rules, settings } = useContent();
  const { scrollTo } = useLocalSearchParams<{ scrollTo?: string }>();
  const scroll = useRef<ScrollViewInstance>(null);
  const scrolled = useRef(false);
  const [query, setQuery] = useState('');

  const found = faq.filter((item) => matchesSearch(query, loc(item.q), loc(item.a)));
  const phone = displayPhone(settings.phone);

  const revealContacts = (y: number) => {
    if (scrollTo !== 'contacts' || scrolled.current) return;
    scrolled.current = true;
    // Ждём завершения перехода между экранами.
    setTimeout(() => scroll.current?.scrollTo({ y: Math.max(0, y - 16), animated: true }), 350);
  };

  return (
    <Screen title={t('faq.title')} scrollRef={scroll}>
      <Card kind="burgundy" style={styles.rules}>
        <Text variant="section" color={theme.onBurgundyAccent}>
          {t('faq.rules')}
        </Text>
        {rules.map((rule, i) => (
          <RichText key={i} color={theme.onBurgundy}>
            {loc(rule)}
          </RichText>
        ))}
      </Card>

      <SectionLabel>{t('faq.questions')}</SectionLabel>
      <View style={[styles.search, { backgroundColor: theme.inputBg, borderColor: theme.burgundyBorder }]}>
        <Search size={20} color={theme.brassText} strokeWidth={1.75} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder={t('faq.search')}
          placeholderTextColor={theme.textMuted}
          selectionColor={theme.brass}
          accessibilityLabel={t('faq.search')}
          autoCorrect={false}
          returnKeyType="search"
          maxFontSizeMultiplier={1.3}
          style={[styles.searchInput, { color: theme.text }]}
        />
      </View>
      <View style={styles.list}>
        {found.map((item) => (
          <Card key={item.q.ru} style={styles.question}>
            <RichText variant="title" size={15} highlight={query}>
              {loc(item.q)}
            </RichText>
            <RichText variant="desc" color={theme.textSecondary} highlight={query}>
              {loc(item.a)}
            </RichText>
          </Card>
        ))}
        {found.length === 0 && (
          <Pressable onPress={() => void openPhone()} accessibilityRole="link" style={styles.empty}>
            <Text color={theme.textSecondary}>{t('faq.empty', { phone })}</Text>
          </Pressable>
        )}
      </View>

      <View onLayout={(e) => revealContacts(e.nativeEvent.layout.y)}>
        <Card style={styles.contacts}>
          <Text variant="section" color={theme.brassText}>
            {t('faq.contacts')}
          </Text>
          <Divider style={styles.contactsDivider} />
          <View style={styles.hours}>
            {[
              { label: t('faq.weekdays'), value: settings.hoursWeekdays },
              { label: t('faq.weekend'), value: settings.hoursWeekend },
            ].map((item) => (
              <View key={item.label} style={[styles.hoursBox, { backgroundColor: theme.inputBg, borderColor: theme.cardBorder }]}>
                <Text variant="small" color={theme.textSecondary} style={styles.upper}>
                  {item.label}
                </Text>
                <Text font="bold" color={theme.brassText}>
                  {item.value}
                </Text>
              </View>
            ))}
          </View>
          <Pressable onPress={() => void openPhone()} accessibilityRole="link" accessibilityLabel={`${t('faq.phone')} ${phone}`} style={styles.contactRow}>
            <Text color={theme.textSecondary}>{t('faq.phone')}</Text>
            <Text font="semibold">{phone}</Text>
          </Pressable>
          <Pressable onPress={() => void openInstagram()} accessibilityRole="link" accessibilityLabel={`${t('faq.instagram')} ${settings.instagram}`} style={styles.contactRow}>
            <Text color={theme.textSecondary}>{t('faq.instagram')}</Text>
            <Text font="semibold" color={theme.brassText}>
              @{settings.instagram}
            </Text>
          </Pressable>
          <OutlineButton title={t('faq.dgis')} tone="input" onPress={() => void openDgis()} style={styles.dgis} />
        </Card>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  rules: { gap: 12 },
  search: { minHeight: 52, borderRadius: 14, borderWidth: 1, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 10 },
  searchInput: { flex: 1, minWidth: 0, minHeight: 50, fontFamily: FONTS.regular, fontSize: 16, paddingVertical: 0 },
  list: { gap: 12, marginTop: 12 },
  question: { gap: 6 },
  empty: { minHeight: 44, justifyContent: 'center' },
  contacts: { marginTop: 24 },
  contactsDivider: { marginTop: 12, marginBottom: 14 },
  hours: { flexDirection: 'row', gap: 10, marginBottom: 8 },
  hoursBox: { flex: 1, borderRadius: 12, borderWidth: 1, padding: 12, justifyContent: 'space-between', gap: 8 },
  upper: { textTransform: 'uppercase' },
  contactRow: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  dgis: { marginTop: 8, minHeight: 46 },
});
