import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { House, Map, QrCode, Ticket, User, type LucideIcon } from 'lucide-react-native';
import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { useTranslation } from 'react-i18next';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming, type CSSTransitionProperties } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PADDING, TAB_BAR_HEIGHT, useTheme } from '@/theme';
import { Press } from './Press';
import { useKeyboardVisible } from './Screen';
import { Text } from './Text';

const TABS: Record<string, { label: string; Icon: LucideIcon }> = {
  home: { label: 'tabs.home', Icon: House },
  guide: { label: 'tabs.guide', Icon: Map },
  'qr/index': { label: 'tabs.qr', Icon: QrCode },
  'tickets/index': { label: 'tabs.tickets', Icon: Ticket },
  profile: { label: 'tabs.profile', Icon: User },
};

/** Плавающий таб-бар. Прячется, пока открыта клавиатура. */
export function TabBar({ state, emitter, navigateToTab }: BottomTabBarProps) {
  const theme = useTheme();
  const { t } = useTranslation();
  const { bottom } = useSafeAreaInsets();
  const keyboard = useKeyboardVisible();

  // Подложка одна на всю панель и переезжает к выбранной вкладке.
  const [barWidth, setBarWidth] = useState(0);
  const tabWidth = Math.max(0, (barWidth - INSET * 2) / state.routes.length);
  const position = useSharedValue(state.index);
  useEffect(() => {
    position.value = withTiming(state.index, { duration: 230, easing: Easing.out(Easing.cubic) });
  }, [state.index, position]);
  const pill = useAnimatedStyle(() => ({ transform: [{ translateX: position.value * tabWidth }] }));
  if (keyboard) return null;

  return (
    <View
      accessibilityRole="tablist"
      onLayout={(e) => setBarWidth(e.nativeEvent.layout.width - 2)}
      style={[styles.bar, { bottom: bottom + PADDING, backgroundColor: theme.card, borderColor: theme.burgundyBorder }]}
    >
      <Animated.View
        pointerEvents="none"
        style={[styles.pill, { width: tabWidth, backgroundColor: theme.brassSoft, borderColor: theme.brass }, pill]}
      />
      {state.routes.map((route, index) => {
        const tab = TABS[route.name];
        if (tab === undefined) return null;
        const focused = index === state.index;
        const color = focused ? theme.brassText : theme.textSecondary;
        return (
          <Press
            key={route.key}
            onPress={() => {
              const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
              if (!focused && !event.defaultPrevented) navigateToTab(route.key);
            }}
            accessibilityRole="tab"
            accessibilityLabel={t(tab.label)}
            accessibilityState={{ selected: focused }}
            style={styles.tab}
          >
            <Animated.View style={[LIFT, { transform: [{ translateY: focused ? -1 : 0 }, { scale: focused ? 1.1 : 1 }] }]}>
              <tab.Icon size={22} color={color} strokeWidth={1.75} />
            </Animated.View>
            <Text
              color={color}
              font={focused ? 'semibold' : 'regular'}
              size={11}
              numberOfLines={1}
              maxFontSizeMultiplier={1.1}
            >
              {t(tab.label)}
            </Text>
          </Press>
        );
      })}
    </View>
  );
}

/** Отступ вкладок от края панели. */
const INSET = 8;

const LIFT: CSSTransitionProperties = { transitionProperty: 'transform', transitionDuration: 200, transitionTimingFunction: 'ease-out' };

const styles = StyleSheet.create({
  bar: {
    position: 'absolute',
    left: PADDING,
    right: PADDING,
    height: TAB_BAR_HEIGHT,
    borderRadius: 22,
    borderWidth: 1,
    padding: INSET,
    flexDirection: 'row',
  },
  pill: { position: 'absolute', left: INSET, top: INSET, bottom: INSET, borderRadius: 16, borderWidth: 1 },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 4 },
});
