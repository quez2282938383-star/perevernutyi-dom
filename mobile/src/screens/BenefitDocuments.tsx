import { Alert, Pressable, StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { Camera, Check } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { DOCUMENT_CODES } from '@shared/types';
import { DOCUMENT_TITLES } from '@/content/seed';
import { useLocalized } from '@/i18n';
import { pickDocumentPhoto, type PhotoSource } from '@/lib/photo';
import { useCart } from '@/store/cart';
import { useTheme } from '@/theme';
import { OutlineButton } from '@/ui/Buttons';
import { Divider } from '@/ui/Card';
import { Text } from '@/ui/Text';

/** Документы к льготным билетам: тип и фото на каждый билет. */
export function BenefitDocuments() {
  const theme = useTheme();
  const { t } = useTranslation();
  const loc = useLocalized();
  const { documents, setDocumentType, setDocumentPhoto } = useCart();

  const pick = async (index: number, source: PhotoSource) => {
    try {
      const result = await pickDocumentPhoto(source);
      if (result.kind === 'ok') setDocumentPhoto(index, result.uri);
      if (result.kind === 'denied') Alert.alert(t('tickets.noCamera'));
    } catch {
      Alert.alert(t('tickets.photoFailed'));
    }
  };
  const choose = (index: number) =>
    Alert.alert(t('tickets.addPhoto'), undefined, [
      { text: t('tickets.takePhoto'), onPress: () => void pick(index, 'camera') },
      { text: t('tickets.fromGallery'), onPress: () => void pick(index, 'gallery') },
      { text: t('common.cancel'), style: 'cancel' },
    ]);

  return (
    <View>
      {documents.map((doc, index) => (
        <View key={index}>
          <Divider style={styles.divider} />
          <Text variant="desc" font="semibold">
            {t('tickets.document', { n: index + 1 })}
          </Text>
          <View style={styles.types} accessibilityRole="radiogroup">
            {DOCUMENT_CODES.map((code) => {
              const selected = doc.type === code;
              return (
                <Pressable
                  key={code}
                  onPress={() => setDocumentType(index, code)}
                  accessibilityRole="radio"
                  accessibilityLabel={loc(DOCUMENT_TITLES[code])}
                  accessibilityState={{ checked: selected }}
                  style={[
                    styles.type,
                    { borderColor: selected ? theme.brass : theme.burgundyBorder, backgroundColor: selected ? theme.brassSoft : theme.inputBg },
                  ]}
                >
                  <Text variant="desc" font="medium" align="center" color={selected ? theme.text : theme.textSecondary}>
                    {loc(DOCUMENT_TITLES[code])}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          {doc.localUri === null ? (
            <OutlineButton
              title={`+ ${t('tickets.addPhoto')}`}
              icon={<Camera size={18} color={theme.brassText} strokeWidth={1.75} />}
              onPress={() => choose(index)}
            />
          ) : (
            <Pressable onPress={() => choose(index)} accessibilityRole="button" accessibilityLabel={t('tickets.replacePhoto')} style={styles.attached}>
              <Image source={{ uri: doc.localUri }} style={styles.thumb} contentFit="cover" transition={150} />
              <Check size={18} color={theme.success} strokeWidth={2.5} />
              <Text variant="desc" font="medium" color={theme.success}>
                {t('tickets.attached')}
              </Text>
            </Pressable>
          )}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  divider: { marginVertical: 14 },
  types: { flexDirection: 'row', gap: 8, marginVertical: 10 },
  type: { flex: 1, minHeight: 44, borderRadius: 10, borderWidth: 1, justifyContent: 'center', paddingHorizontal: 6 },
  attached: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44 },
  thumb: { width: 40, height: 40, borderRadius: 8, marginRight: 4 },
});
