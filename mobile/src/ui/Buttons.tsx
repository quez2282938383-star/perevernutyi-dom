import type { ReactNode } from 'react';
import { ActivityIndicator, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { ArrowRight, Check, Minus, Plus } from 'lucide-react-native';
import Animated, { LayoutAnimationConfig, ZoomIn } from 'react-native-reanimated';
import { haptic } from '@/lib/haptics';
import { useTheme } from '@/theme';
import { Press } from './Press';
import { Text } from './Text';

interface PrimaryButtonProps {
  title: string;
  onPress: () => void;
  icon?: 'arrow' | 'check';
  /** Например, сумма перед стрелкой. */
  value?: string;
  disabled?: boolean;
  loading?: boolean;
  tone?: 'brass' | 'burgundy';
  style?: StyleProp<ViewStyle>;
}

/** Главная кнопка экрана (CTA). */
export function PrimaryButton({ title, onPress, icon = 'arrow', value, disabled = false, loading = false, tone = 'brass', style }: PrimaryButtonProps) {
  const theme = useTheme();
  const inactive = disabled || loading;
  const color = tone === 'brass' ? theme.onBrass : theme.onBurgundy;
  const Icon = icon === 'check' ? Check : ArrowRight;
  return (
    <Press
      disabled={inactive}
      onPress={() => {
        haptic.light();
        onPress();
      }}
      accessibilityRole="button"
      accessibilityLabel={value === undefined ? title : `${title}, ${value}`}
      accessibilityState={{ disabled: inactive, busy: loading }}
      style={[
        styles.cta,
        tone === 'brass'
          ? { backgroundColor: theme.brass }
          : { backgroundColor: theme.burgundyCard, borderColor: theme.burgundyBorder, borderWidth: 1 },
        disabled && styles.disabled,
        style,
      ]}
    >
      <Text variant="cta" color={color} style={styles.flex}>
        {title}
      </Text>
      {value !== undefined && !loading && (
        <Text variant="cta" color={color} numberOfLines={1}>
          {value}
        </Text>
      )}
      {loading ? (
        <ActivityIndicator color={color} />
      ) : (
        <Icon size={22} color={tone === 'brass' ? color : theme.onBurgundyAccent} strokeWidth={2.25} />
      )}
    </Press>
  );
}

interface OutlineButtonProps {
  title: string;
  onPress: () => void;
  icon?: ReactNode;
  tone?: 'plain' | 'input' | 'burgundy' | 'logout' | 'brass';
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}

/** Вторичная кнопка с обводкой. */
export function OutlineButton({ title, onPress, icon, tone = 'plain', disabled = false, style }: OutlineButtonProps) {
  const theme = useTheme();
  const tones: Record<NonNullable<OutlineButtonProps['tone']>, { bg: string; border: string; text: string }> = {
    plain: { bg: 'transparent', border: theme.burgundyBorder, text: theme.text },
    input: { bg: theme.inputBg, border: theme.cardBorder, text: theme.text },
    burgundy: { bg: theme.burgundy, border: theme.burgundyBorder, text: theme.onBurgundy },
    logout: { bg: theme.logoutBg, border: theme.burgundy, text: theme.onBurgundy },
    brass: { bg: theme.brass, border: theme.brass, text: theme.onBrass },
  };
  const { bg, border, text } = tones[tone];
  return (
    <Press
      disabled={disabled}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ disabled }}
      style={[
        styles.outline,
        { backgroundColor: bg, borderColor: border },
        disabled && styles.disabled,
        style,
      ]}
    >
      {icon}
      <Text variant="desc" font="semibold" color={text} align="center" style={styles.shrink}>
        {title}
      </Text>
    </Press>
  );
}

interface SegmentedProps<T extends string> {
  options: readonly { value: T; label: string; icon?: (color: string) => ReactNode }[];
  value: T;
  onChange: (value: T) => void;
}

export function SegmentedControl<T extends string>({ options, value, onChange }: SegmentedProps<T>) {
  const theme = useTheme();
  return (
    <View style={styles.segments} accessibilityRole="tablist">
      {options.map((option) => {
        const active = option.value === value;
        const color = active ? theme.onBrass : theme.text;
        return (
          <Press
            key={option.value}
            onPress={() => onChange(option.value)}
            accessibilityRole="tab"
            accessibilityLabel={option.label}
            accessibilityState={{ selected: active }}
            style={[
              styles.segment,
              active
                ? { backgroundColor: theme.brass, borderColor: theme.brass }
                : { backgroundColor: theme.card, borderColor: theme.cardBorder },
            ]}
          >
            {option.icon?.(color)}
            <Text variant="segment" color={color} align="center" style={styles.shrink}>
              {option.label}
            </Text>
          </Press>
        );
      })}
    </View>
  );
}

interface StepperProps {
  value: number;
  onStep: (direction: 1 | -1) => void;
  canAdd: boolean;
  moreLabel: string;
  lessLabel: string;
}

export function Stepper({ value, onStep, canAdd, moreLabel, lessLabel }: StepperProps) {
  const theme = useTheme();
  const button = (direction: 1 | -1) => {
    const isPlus = direction === 1;
    const enabled = isPlus ? canAdd : value > 0;
    const Icon = isPlus ? Plus : Minus;
    return (
      <Press
        disabled={!enabled}
        onPress={() => {
          haptic.light();
          onStep(direction);
        }}
        accessibilityRole="button"
        accessibilityLabel={isPlus ? moreLabel : lessLabel}
        accessibilityState={{ disabled: !enabled }}
        style={[
          styles.step,
          isPlus
            ? { borderColor: theme.brass, backgroundColor: theme.brassSoft }
            : { borderColor: theme.burgundyBorder, backgroundColor: theme.inputBg },
          !enabled && styles.stepOff,
        ]}
      >
        <Icon size={18} color={theme.brassText} strokeWidth={2.5} />
      </Press>
    );
  };
  return (
    <View style={styles.stepper}>
      {button(-1)}
      {/* Число чуть «подпрыгивает» при изменении, но не при открытии экрана. */}
      <LayoutAnimationConfig skipEntering>
        <Animated.View key={value} entering={ZoomIn.duration(130)}>
          <Text variant="title" align="center" color={value === 0 ? theme.textSecondary : theme.text} style={styles.count}>
            {value}
          </Text>
        </Animated.View>
      </LayoutAnimationConfig>
      {button(1)}
    </View>
  );
}

export function Chip({ label, selected, onPress, disabled = false, style }: { label: string; selected: boolean; onPress: () => void; disabled?: boolean; style?: StyleProp<ViewStyle> }) {
  const theme = useTheme();
  return (
    <Press
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityLabel={label}
      disabled={disabled}
      accessibilityState={{ selected, checked: selected, disabled }}
      style={[
        styles.chip,
        { backgroundColor: theme.card, borderColor: selected ? theme.brass : theme.cardBorder },
        disabled && styles.disabled,
        style,
      ]}
    >
      {selected && <Animated.View entering={ZoomIn.duration(140)} style={[styles.dot, { backgroundColor: theme.brass }]} />}
      <Text variant="desc" font="medium" color={selected ? theme.text : theme.textSecondary} align="center" style={styles.shrink}>
        {label}
      </Text>
    </Press>
  );
}

const styles = StyleSheet.create({
  cta: {
    minHeight: 60,
    borderRadius: 14,
    paddingHorizontal: 20,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  disabled: { opacity: 0.45 },
  flex: { flex: 1 },
  shrink: { flexShrink: 1 },
  outline: {
    minHeight: 44,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  segments: { flexDirection: 'row', gap: 8 },
  segment: {
    flex: 1,
    minHeight: 48,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 6,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  stepper: { flexDirection: 'row', alignItems: 'center' },
  step: { width: 44, height: 44, borderRadius: 10, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  stepOff: { opacity: 0.35 },
  count: { minWidth: 34 },
  chip: {
    minHeight: 52,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  dot: { width: 8, height: 8, borderRadius: 4 },
});
