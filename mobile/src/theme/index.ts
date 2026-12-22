import { useSettings } from '@/store/settings';

export interface Theme {
  dark: boolean;
  bg: string;
  card: string;
  cardBorder: string;
  /** Заливки. */
  brass: string;
  /** Текстовые акценты и иконки. */
  brassText: string;
  brassSoft: string;
  burgundy: string;
  burgundyCard: string;
  burgundyBorder: string;
  onBurgundy: string;
  onBurgundyAccent: string;
  logoutBg: string;
  text: string;
  textSecondary: string;
  textMuted: string;
  inputBg: string;
  onBrass: string;
  darkButton: string;
  onDarkButton: string;
  success: string;
  successDot: string;
  danger: string;
  divider: string;
  qrBg: string;
  qrFg: string;
}

const shared = {
  brass: '#D98A2B',
  burgundy: '#5C1A1B',
  onBurgundy: '#FBF6EE',
  onBurgundyAccent: '#E39A3F',
  burgundyBorder: 'rgba(217,138,43,0.35)',
  onBrass: '#231917',
  darkButton: '#231917',
  onDarkButton: '#FBF6EE',
  successDot: '#4ADE9A',
  danger: '#F05A4F',
  qrBg: '#FBF6EE',
  qrFg: '#231917',
};

export const darkTheme: Theme = {
  ...shared,
  dark: true,
  bg: '#120D0B',
  card: '#231917',
  cardBorder: 'rgba(217,138,43,0.22)',
  brassText: '#D98A2B',
  brassSoft: 'rgba(217,138,43,0.18)',
  burgundyCard: '#4A1616',
  logoutBg: '#3A1414',
  text: '#FBF6EE',
  textSecondary: 'rgba(251,246,238,0.62)',
  textMuted: 'rgba(251,246,238,0.42)',
  inputBg: '#0F0B09',
  success: '#4ADE9A',
  divider: 'rgba(217,138,43,0.25)',
};

export const lightTheme: Theme = {
  ...shared,
  dark: false,
  bg: '#FBF6EE',
  card: '#FFFFFF',
  cardBorder: 'rgba(92,26,27,0.14)',
  brassText: '#9C5B0E',
  brassSoft: 'rgba(217,138,43,0.16)',
  burgundyCard: '#5C1A1B',
  logoutBg: '#5C1A1B',
  text: '#231917',
  textSecondary: 'rgba(35,25,23,0.68)',
  textMuted: 'rgba(35,25,23,0.45)',
  inputBg: '#F3ECE1',
  success: '#0F7340',
  divider: 'rgba(217,138,43,0.35)',
};

export function useTheme(): Theme {
  return useSettings((s) => s.theme) === 'light' ? lightTheme : darkTheme;
}

export const FONTS = {
  title: 'Oswald_700Bold',
  regular: 'Inter_400Regular',
  italic: 'Inter_400Regular_Italic',
  medium: 'Inter_500Medium',
  semibold: 'Inter_600SemiBold',
  bold: 'Inter_700Bold',
  mono: 'JetBrainsMono_700Bold',
} as const;

export type FontKey = keyof typeof FONTS;

export const PADDING = 16;
export const TAB_BAR_HEIGHT = 76;
