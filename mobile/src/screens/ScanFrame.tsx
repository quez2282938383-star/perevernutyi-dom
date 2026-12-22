import { useEffect, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { useTheme } from '@/theme';

const FRAME = 150;

/** Тёмная область с латунными уголками и бегущей линией. */
export function ScanFrame({ children, active }: { children: ReactNode; active: boolean }) {
  const theme = useTheme();
  const shift = useSharedValue(0);
  useEffect(() => {
    shift.value = active
      ? withRepeat(withTiming(1, { duration: 1800, easing: Easing.inOut(Easing.quad) }), -1, true)
      : withTiming(0.5);
  }, [active, shift]);
  const line = useAnimatedStyle(() => ({ transform: [{ translateY: (shift.value - 0.5) * (FRAME - 30) }] }));
  const corner = { borderColor: theme.brass };
  return (
    <View style={[styles.area, { borderColor: theme.cardBorder }]}>
      {children}
      <View style={styles.frame} pointerEvents="none">
        <View style={[styles.corner, styles.tl, corner]} />
        <View style={[styles.corner, styles.tr, corner]} />
        <View style={[styles.corner, styles.bl, corner]} />
        <View style={[styles.corner, styles.br, corner]} />
        <Animated.View style={[styles.line, { backgroundColor: theme.brass }, line]} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  area: { height: 240, borderRadius: 14, borderWidth: 1, overflow: 'hidden', backgroundColor: '#0F0B09', alignItems: 'center', justifyContent: 'center' },
  frame: { width: FRAME, height: FRAME, alignItems: 'center', justifyContent: 'center', marginBottom: 24 },
  corner: { position: 'absolute', width: 24, height: 24 },
  tl: { top: 0, left: 0, borderTopWidth: 2, borderLeftWidth: 2 },
  tr: { top: 0, right: 0, borderTopWidth: 2, borderRightWidth: 2 },
  bl: { bottom: 0, left: 0, borderBottomWidth: 2, borderLeftWidth: 2 },
  br: { bottom: 0, right: 0, borderBottomWidth: 2, borderRightWidth: 2 },
  line: { width: FRAME - 16, height: 2, borderRadius: 1 },
});
