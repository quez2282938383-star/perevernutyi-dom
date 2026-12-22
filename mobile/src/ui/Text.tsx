import { Text as RNText, type StyleProp, type TextProps, type TextStyle } from 'react-native';
import { highlightRich } from '@shared/richText';
import { FONTS, useTheme, type FontKey } from '@/theme';

const VARIANTS = {
  header: { fontFamily: FONTS.title, fontSize: 30, lineHeight: 38, letterSpacing: 0.3, textTransform: 'uppercase' },
  photo: { fontFamily: FONTS.title, fontSize: 34, lineHeight: 44, letterSpacing: 0.3, textTransform: 'uppercase' },
  cta: { fontFamily: FONTS.title, fontSize: 20, lineHeight: 28, letterSpacing: 0.2, textTransform: 'uppercase' },
  section: { fontFamily: FONTS.bold, fontSize: 13, lineHeight: 18, letterSpacing: 1.5, textTransform: 'uppercase' },
  title: { fontFamily: FONTS.semibold, fontSize: 17, lineHeight: 23 },
  body: { fontFamily: FONTS.regular, fontSize: 15, lineHeight: 22 },
  desc: { fontFamily: FONTS.regular, fontSize: 14, lineHeight: 20 },
  small: { fontFamily: FONTS.regular, fontSize: 12.5, lineHeight: 18 },
  price: { fontFamily: FONTS.bold, fontSize: 20, lineHeight: 26 },
  segment: { fontFamily: FONTS.bold, fontSize: 13, lineHeight: 17 },
  mono: { fontFamily: FONTS.mono, fontSize: 16, lineHeight: 22 },
} satisfies Record<string, TextStyle>;

export type TextVariant = keyof typeof VARIANTS;

interface Props extends TextProps {
  variant?: TextVariant;
  color?: string;
  font?: FontKey;
  size?: number;
  align?: 'left' | 'center' | 'right';
}

export function Text({ variant = 'body', color, font, size, align, style, ...rest }: Props) {
  const theme = useTheme();
  const extra: TextStyle = {
    color: color ?? theme.text,
    ...(font === undefined ? {} : { fontFamily: FONTS[font] }),
    ...(size === undefined ? {} : { fontSize: size, lineHeight: Math.round(size * 1.35) }),
    ...(align === undefined ? {} : { textAlign: align }),
  };
  // Android меряет ширину строки до textTransform и для узкого Oswald ошибается:
  // заглавные буквы получаются шире замеренного, и последняя буква («Й») уезжает
  // на новую строку или обрезается. Поэтому переводим текст в верхний регистр сами.
  const base: TextStyle = VARIANTS[variant];
  const { children, ...props } = rest;
  const upper = base.textTransform === 'uppercase' && isPlainText(children);
  const content = upper ? toUpper(children) : children;
  return (
    <RNText maxFontSizeMultiplier={1.3} {...props} style={[base, extra, upper && NO_TRANSFORM, style]}>
      {content}
    </RNText>
  );
}

const NO_TRANSFORM: TextStyle = { textTransform: 'none' };

type PlainChildren = string | number | (string | number)[];

function isPlainText(children: TextProps['children']): children is PlainChildren {
  if (typeof children === 'string' || typeof children === 'number') return true;
  return Array.isArray(children) && children.every((c) => typeof c === 'string' || typeof c === 'number');
}

function toUpper(children: PlainChildren): string {
  const text = Array.isArray(children) ? children.join('') : String(children);
  return text.toLocaleUpperCase('ru-RU');
}

interface RichProps extends Omit<Props, 'children' | 'style'> {
  children: string;
  /** Цвет жирных фрагментов. */
  boldColor?: string;
  highlight?: string;
  style?: StyleProp<TextStyle>;
}

/** Текст с разметкой `**жирный**` и `*курсив*`. */
export function RichText({ children, boldColor, highlight = '', ...rest }: RichProps) {
  const theme = useTheme();
  return (
    <Text {...rest}>
      {highlightRich(children, highlight).map((segment, i) => {
        if (!segment.bold && !segment.italic && !segment.match) return segment.text;
        const accent = segment.match ? theme.brassText : segment.bold ? boldColor : undefined;
        const style: TextStyle = {
          ...(segment.bold ? { fontFamily: FONTS.bold } : {}),
          ...(segment.italic ? { fontFamily: FONTS.italic } : {}),
          ...(accent === undefined ? {} : { color: accent }),
        };
        return (
          <RNText key={i} style={style}>
            {segment.text}
          </RNText>
        );
      })}
    </Text>
  );
}
