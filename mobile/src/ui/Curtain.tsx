import { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';

const CLOSE_MS = 110;
const OPEN_MS = 200;

type Runner = (color: string, apply: () => void) => void;
let runner: Runner | null = null;

/**
 * Смена темы и языка перерисовывает всё приложение разом. Чтобы это не выглядело
 * рывком, экран на долю секунды плавно уходит в цвет фона и возвращается уже новым.
 */
export function changeSmoothly(color: string, apply: () => void): void {
  if (runner === null) apply();
  else runner(color, apply);
}

export function Curtain() {
  const reduced = useReducedMotion();
  const opacity = useSharedValue(0);
  const [color, setColor] = useState<string | null>(null);
  const busy = useRef(false);

  const run = useCallback<Runner>(
    (next, apply) => {
      if (reduced) {
        apply();
        return;
      }
      if (busy.current) return;
      busy.current = true;
      setColor(next);
      opacity.set(withTiming(1, { duration: CLOSE_MS }));
      setTimeout(() => {
        apply();
        // Два кадра на перерисовку под закрытой шторкой.
        requestAnimationFrame(() =>
          requestAnimationFrame(() => {
            opacity.set(withTiming(0, { duration: OPEN_MS }));
            setTimeout(() => {
              setColor(null);
              busy.current = false;
            }, OPEN_MS);
          }),
        );
      }, CLOSE_MS + 20);
    },
    [opacity, reduced],
  );

  useEffect(() => {
    runner = run;
    return () => {
      runner = null;
    };
  }, [run]);

  const style = useAnimatedStyle(() => ({ opacity: opacity.get() }));
  // Пока шторка движется, она же не пропускает случайные нажатия.
  return (
    <Animated.View
      pointerEvents={color === null ? 'none' : 'auto'}
      style={[StyleSheet.absoluteFill, { backgroundColor: color ?? 'transparent' }, style]}
    />
  );
}
