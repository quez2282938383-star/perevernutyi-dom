import { useState } from 'react';
import { Pressable, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { type CSSTransitionProperties } from 'react-native-reanimated';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/** Плавная смена цвета, обводки и нажатия. */
export const SMOOTH: CSSTransitionProperties = {
  transitionProperty: ['transform', 'opacity', 'backgroundColor', 'borderColor'],
  transitionDuration: 160,
  transitionTimingFunction: 'ease-out',
};

const IDLE: ViewStyle = { opacity: 1, transform: [{ scale: 1 }] };
const PRESSED: ViewStyle = { opacity: 0.85, transform: [{ scale: 0.975 }] };

interface PressProps extends Omit<PressableProps, 'style' | 'onPressIn' | 'onPressOut'> {
  style?: StyleProp<ViewStyle>;
}

/** Кнопка, которая мягко «проседает» под пальцем. */
export function Press({ style, disabled, ...props }: PressProps) {
  const [pressed, setPressed] = useState(false);
  return (
    <AnimatedPressable
      {...props}
      disabled={disabled}
      onPressIn={() => setPressed(true)}
      onPressOut={() => setPressed(false)}
      style={[pressed && disabled !== true ? PRESSED : IDLE, style, SMOOTH]}
    />
  );
}
