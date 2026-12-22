import type { ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { ArrowRight, ArrowUpRight } from 'lucide-react-native';
import { useTheme } from '@/theme';
import { Press } from './Press';
import { Text } from './Text';

interface CardProps {
  children: ReactNode;
  kind?: 'plain' | 'highlight' | 'burgundy';
  padded?: boolean;
  style?: StyleProp<ViewStyle>;
}

export function useCardStyle(kind: NonNullable<CardProps['kind']>): ViewStyle {
  const theme = useTheme();
  if (kind === 'burgundy') return { backgroundColor: theme.burgundyCard, borderColor: theme.burgundyBorder };
  return { backgroundColor: theme.card, borderColor: kind === 'highlight' ? theme.brass : theme.cardBorder };
}

export function Card({ children, kind = 'plain', padded = true, style }: CardProps) {
  const colors = useCardStyle(kind);
  return <View style={[styles.card, colors, padded && styles.padded, style]}>{children}</View>;
}

interface PressCardProps extends CardProps {
  onPress: () => void;
  label: string;
  role?: 'button' | 'checkbox' | 'link';
  checked?: boolean;
}

export function PressCard({ children, kind = 'plain', padded = true, style, onPress, label, role = 'button', checked }: PressCardProps) {
  const colors = useCardStyle(kind);
  return (
    <Press
      onPress={onPress}
      accessibilityRole={role}
      accessibilityLabel={label}
      {...(checked === undefined ? {} : { accessibilityState: { checked } })}
      style={[styles.card, colors, padded && styles.padded, style]}
    >
      {children}
    </Press>
  );
}

export function SectionLabel({ children, style }: { children: string; style?: StyleProp<ViewStyle> }) {
  const theme = useTheme();
  return (
    <View style={[styles.section, style]}>
      <Text variant="section" color={theme.brassText} accessibilityRole="header">
        {children}
      </Text>
    </View>
  );
}

interface LinkRowProps {
  title: string;
  subtitle?: string;
  onPress: () => void;
  external?: boolean;
  role?: 'button' | 'link';
}

/** Содержимое строки-ссылки: заголовок, подпись и стрелка. */
function LinkRowBody({ title, subtitle, external }: Pick<LinkRowProps, 'title' | 'subtitle' | 'external'>) {
  const theme = useTheme();
  const Arrow = external ? ArrowUpRight : ArrowRight;
  return (
    <View style={styles.row}>
      <View style={styles.flex}>
        <Text variant="title" font="medium">
          {title}
        </Text>
        {subtitle !== undefined && (
          <Text variant="desc" color={theme.textSecondary} style={styles.subtitle}>
            {subtitle}
          </Text>
        )}
      </View>
      <Arrow size={20} color={theme.brassText} strokeWidth={2} />
    </View>
  );
}

export function LinkRow({ onPress, role = 'button', ...body }: LinkRowProps) {
  return (
    <PressCard onPress={onPress} label={body.title} role={role}>
      <LinkRowBody {...body} />
    </PressCard>
  );
}

/** Та же строка без собственной карточки — для списков внутри общей карточки. */
export function PlainLinkRow({ onPress, role = 'button', ...body }: LinkRowProps) {
  return (
    <Press
      onPress={onPress}
      accessibilityRole={role}
      accessibilityLabel={body.title}
      style={styles.plainRow}
    >
      <LinkRowBody {...body} />
    </Press>
  );
}

export function Divider({ style }: { style?: StyleProp<ViewStyle> }) {
  const theme = useTheme();
  return <View style={[styles.divider, { backgroundColor: theme.divider }, style]} />;
}

const styles = StyleSheet.create({
  card: { borderRadius: 16, borderWidth: 1, overflow: 'hidden' },
  padded: { padding: 16 },
  section: { marginTop: 24, marginBottom: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  plainRow: { paddingVertical: 14, minHeight: 44 },
  flex: { flex: 1 },
  subtitle: { marginTop: 3 },
  divider: { height: 1 },
});
