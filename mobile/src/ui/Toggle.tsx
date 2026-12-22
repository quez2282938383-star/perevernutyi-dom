import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View, type LayoutRectangle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useTheme } from '@/theme';
import { Text } from './Text';

interface ToggleProps<T extends string> {
  options: readonly [{ value: T; label: string }, { value: T; label: string }];
  value: T;
  onChange: (value: T) => void;
}

/** Переключатель «А / Б»: подчёркивание переезжает к выбранному варианту. */
export function Toggle<T extends string>({ options, value, onChange }: ToggleProps<T>) {
  const theme = useTheme();
  const [boxes, setBoxes] = useState<Partial<Record<T, LayoutRectangle>>>({});
  const x = useSharedValue(0);
  const width = useSharedValue(0);
  const target = boxes[value];

  useEffect(() => {
    if (target === undefined) return;
    const left = target.x + PAD;
    const size = target.width - PAD * 2;
    // Первый показ — сразу на месте, дальше с анимацией.
    const first = width.value === 0;
    x.value = first ? left : withTiming(left, { duration: 220 });
    width.value = first ? size : withTiming(size, { duration: 220 });
  }, [target, x, width]);
  const underline = useAnimatedStyle(() => ({ width: width.value, transform: [{ translateX: x.value }] }));

  const option = ({ value: own, label }: { value: T; label: string }) => {
    const active = own === value;
    return (
      <Pressable
        onPress={() => {
          if (!active) onChange(own);
        }}
        onLayout={(e) => {
          const { layout } = e.nativeEvent;
          setBoxes((prev) => ({ ...prev, [own]: layout }));
        }}
        hitSlop={{ top: 6, bottom: 6 }}
        accessibilityRole="radio"
        accessibilityLabel={label}
        accessibilityState={{ checked: active }}
        style={styles.option}
      >
        <Text variant="desc" font={active ? 'semibold' : 'medium'} color={active ? theme.brassText : theme.textSecondary}>
          {label}
        </Text>
      </Pressable>
    );
  };
  return (
    <View style={[styles.toggle, { backgroundColor: theme.inputBg, borderColor: theme.burgundyBorder }]} accessibilityRole="radiogroup">
      {option(options[0])}
      <Text variant="desc" color={theme.textMuted}>
        /
      </Text>
      {option(options[1])}
      <Animated.View pointerEvents="none" style={[styles.underline, { backgroundColor: theme.brassText }, underline]} />
    </View>
  );
}

const PAD = 8;
const styles = StyleSheet.create({
  toggle: { flexDirection: 'row', alignItems: 'center', borderRadius: 10, borderWidth: 1, paddingHorizontal: 4 },
  option: { minHeight: 36, minWidth: 44, alignItems: 'center', justifyContent: 'center', paddingHorizontal: PAD },
  underline: { position: 'absolute', left: 0, bottom: 5, height: 1.5, borderRadius: 1 },
});
