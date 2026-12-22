import { useState } from 'react';
import { ActivityIndicator, Modal, Pressable, StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { X } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { API_URL, COMMON_HEADERS } from '@/api/client';
import { getTokens } from '@/lib/tokens';
import { Text } from '@/ui/Text';

const MAX_ZOOM = 5;

function ZoomableScan({ documentId }: { documentId: number }) {
  const { t } = useTranslation();
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const scale = useSharedValue(1);
  const savedScale = useSharedValue(1);
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const savedX = useSharedValue(0);
  const savedY = useSharedValue(0);

  const pinch = Gesture.Pinch()
    .onUpdate((e) => {
      scale.value = Math.min(MAX_ZOOM, Math.max(1, savedScale.value * e.scale));
    })
    .onEnd(() => {
      savedScale.value = scale.value;
      if (scale.value === 1) {
        x.value = withTiming(0);
        y.value = withTiming(0);
        savedX.value = 0;
        savedY.value = 0;
      }
    });
  const pan = Gesture.Pan()
    .onUpdate((e) => {
      if (scale.value === 1) return;
      x.value = savedX.value + e.translationX;
      y.value = savedY.value + e.translationY;
    })
    .onEnd(() => {
      savedX.value = x.value;
      savedY.value = y.value;
    });
  const doubleTap = Gesture.Tap()
    .numberOfTaps(2)
    .onEnd(() => {
      const next = scale.value > 1 ? 1 : 2.5;
      scale.value = withTiming(next);
      savedScale.value = next;
      x.value = withTiming(0);
      y.value = withTiming(0);
      savedX.value = 0;
      savedY.value = 0;
    });
  const animated = useAnimatedStyle(() => ({
    transform: [{ translateX: x.value }, { translateY: y.value }, { scale: scale.value }],
  }));

  return (
    <View style={styles.flex}>
      <GestureDetector gesture={Gesture.Simultaneous(pinch, pan, doubleTap)}>
        <Animated.View style={[styles.flex, animated]}>
          <Image
            source={{
              uri: `${API_URL}/admin/documents/${documentId}/file`,
              headers: { ...COMMON_HEADERS, Authorization: `Bearer ${getTokens()?.access ?? ''}` },
            }}
            // Личный документ не должен оставаться в кэше телефона кассира.
            cachePolicy="none"
            style={styles.flex}
            contentFit="contain"
            transition={150}
            onLoad={() => setState('ready')}
            onError={() => setState('failed')}
          />
        </Animated.View>
      </GestureDetector>
      {state !== 'ready' && (
        <View style={styles.center} pointerEvents="none">
          {state === 'loading' ? <ActivityIndicator color="#D98A2B" /> : <Text color="#FBF6EE">{t('errors.unknown')}</Text>}
        </View>
      )}
    </View>
  );
}

/** Полноэкранный просмотр фото льготного документа. */
export function DocumentViewer({ documentId, onClose }: { documentId: number | null; onClose: () => void }) {
  const { t } = useTranslation();
  const { top } = useSafeAreaInsets();
  return (
    <Modal visible={documentId !== null} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <GestureHandlerRootView style={styles.root}>
        {documentId !== null && <ZoomableScan key={documentId} documentId={documentId} />}
        <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel={t('common.close')} style={[styles.close, { top: top + 12 }]}>
          <X size={24} color="#FBF6EE" strokeWidth={2} />
        </Pressable>
      </GestureHandlerRootView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  root: { flex: 1, backgroundColor: 'rgba(0,0,0,0.96)' },
  center: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  close: { position: 'absolute', right: 16, width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(35,25,23,0.9)', alignItems: 'center', justifyContent: 'center' },
});
