import { StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { IMAGES, IMAGE_POSITION, type ImageKey } from '@/content/images';
import { Card, Divider } from './Card';
import { RichText, Text } from './Text';

export function PhotoCard({ image, title, text }: { image: ImageKey; title: string; text: string }) {
  return (
    <Card kind="highlight" padded={false}>
      <View style={styles.photo}>
        <Image
          source={IMAGES[image]}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          contentPosition={{ left: '50%', top: IMAGE_POSITION[image] ?? '50%' }}
          transition={150}
          accessibilityLabel={title}
        />
        <Svg style={StyleSheet.absoluteFill} width="100%" height="100%" pointerEvents="none">
          <Defs>
            <LinearGradient id="shade" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0.45" stopColor="#000" stopOpacity="0" />
              <Stop offset="1" stopColor="#000" stopOpacity="0.55" />
            </LinearGradient>
          </Defs>
          <Rect width="100%" height="100%" fill="url(#shade)" />
        </Svg>
        <Text variant="photo" color="#FFFFFF" style={styles.title}>
          {title}
        </Text>
      </View>
      <Divider />
      <RichText style={styles.text}>{text}</RichText>
    </Card>
  );
}

const styles = StyleSheet.create({
  photo: { height: 220, justifyContent: 'flex-end' },
  title: {
    paddingHorizontal: 16,
    paddingBottom: 8,
    textShadowColor: 'rgba(0,0,0,0.75)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 8,
  },
  text: { padding: 16 },
});
