import { ScrollView, StyleSheet } from 'react-native';
import { useTranslation } from 'react-i18next';
import { bookingDates, dateProblem, lastEntryTime } from '@shared/dates';
import { shortDate } from '@/i18n';
import { useContent } from '@/store/content';
import { useSettings } from '@/store/settings';
import { PADDING, useTheme } from '@/theme';
import { Chip } from '@/ui/Buttons';
import { Text } from '@/ui/Text';

/** Дни, на которые сейчас можно записаться: без закрытых и без сегодняшнего вечера. */
export function useOpenDates(): string[] {
  const settings = useContent((s) => s.settings);
  return bookingDates().filter((date) => dateProblem(date, settings) === null);
}

interface Props {
  value: string | null;
  onChange: (date: string) => void;
  /** Текущая дата билета при переносе: её выбирать незачем. */
  except?: string;
}

/** Лента дат. Недоступные дни видны, но не нажимаются. */
export function VisitDates({ value, onChange, except }: Props) {
  const theme = useTheme();
  const { t } = useTranslation();
  const lang = useSettings((s) => s.lang);
  const settings = useContent((s) => s.settings);
  const dates = bookingDates();
  const today = dates[0] ?? '';
  const late = dateProblem(today, settings) === 'late';
  return (
    <>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.dates} contentContainerStyle={styles.content}>
        {dates.map((date, i) => (
          <Chip
            key={date}
            label={i === 0 ? t('tickets.today') : i === 1 ? t('tickets.tomorrow') : shortDate(date, lang)}
            selected={date === value}
            disabled={date === except || dateProblem(date, settings) !== null}
            onPress={() => onChange(date)}
          />
        ))}
      </ScrollView>
      {late && (
        <Text variant="small" color={theme.textSecondary} style={styles.note}>
          {t('tickets.todayClosed', { time: lastEntryTime(today, settings) ?? '' })}
        </Text>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  dates: { marginHorizontal: -PADDING },
  content: { paddingHorizontal: PADDING, gap: 8 },
  note: { marginTop: 10 },
});
