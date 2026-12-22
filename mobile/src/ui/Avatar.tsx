import { StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { User } from 'lucide-react-native';
import { API_URL, COMMON_HEADERS } from '@/api/client';
import { useTheme } from '@/theme';

/** Круглый аватар; без фото — значок, как на макете. */
export function Avatar({ avatar, size }: { avatar: string | null; size: number }) {
  const theme = useTheme();
  return (
    <View style={[styles.box, { width: size, height: size, borderRadius: size / 2, backgroundColor: theme.burgundy, borderColor: theme.brass }]}>
      {avatar === null ? (
        <User size={size * 0.42} color={theme.onBurgundyAccent} strokeWidth={1.75} />
      ) : (
        <Image
          source={{ uri: `${API_URL}/avatars/${avatar}`, headers: COMMON_HEADERS }}
          cachePolicy="disk"
          style={styles.photo}
          contentFit="cover"
          transition={200}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderWidth: 2, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  photo: { width: '100%', height: '100%' },
});
