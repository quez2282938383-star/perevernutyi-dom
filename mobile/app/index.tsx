import { useEffect, useState } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import Constants from 'expo-constants';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useTranslation } from 'react-i18next';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { IMAGES } from '@/content/images';
import { Text } from '@/ui/Text';

/** Шрифты и база к этому моменту уже готовы: экран держится, чтобы не мелькнуть. */
const SPLASH_MS = 1400;

export default function LoadingScreen() {
  const { t } = useTranslation();
  const { bottom } = useSafeAreaInsets();
  // Градиент рисуем в точных пикселях окна: с width="100%" Android-версия
  // react-native-svg иногда берёт ширину до раскладки, и справа оставалась тёмная полоса.
  const win = useWindowDimensions();
  const [size, setSize] = useState({ width: win.width, height: win.height });
  const { width, height } = size;
  // «ПЕРЕВЁРНУТЫЙ ДОМ» в Oswald Bold — 8,95 кегля + межбуквенный интервал.
  const nameSize = Math.min(34, (win.width - 48) / 9.6);
  useEffect(() => {
    const id = setTimeout(() => router.replace('/home'), SPLASH_MS);
    return () => clearTimeout(id);
  }, []);

  return (
    <View
      style={styles.root}
      onLayout={(e) => setSize({ width: e.nativeEvent.layout.width, height: e.nativeEvent.layout.height })}
    >
      <StatusBar style="light" />
      <Svg style={[StyleSheet.absoluteFill, { width, height }]} width={width} height={height}>
        <Defs>
          <LinearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0.15" stopColor="#000000" />
            <Stop offset="1" stopColor="#7A4A16" />
          </LinearGradient>
        </Defs>
        <Rect x={0} y={0} width={width} height={height} fill="url(#bg)" />
      </Svg>
      <Image source={IMAGES.logo} style={styles.logo} contentFit="contain" />
      <Text
        variant="header"
        size={nameSize}
        color="#FBF6EE"
        align="center"
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.7}
        maxFontSizeMultiplier={1}
        style={styles.name}
      >
        {t('brand')}
      </Text>
      <Text variant="small" color="rgba(251,246,238,0.55)" style={[styles.version, { bottom: bottom + 28 }]}>
        v{Constants.expoConfig?.version ?? '1.0.0'}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, alignSelf: 'stretch', backgroundColor: '#000000', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  logo: { width: 240, height: 240 },
  name: { marginTop: 20, letterSpacing: 1 },
  version: { position: 'absolute' },
});
