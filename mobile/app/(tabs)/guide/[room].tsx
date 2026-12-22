import { useEffect } from 'react';
import { StyleSheet } from 'react-native';
import { Redirect, useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { isImageKey } from '@/content/images';
import { useLocalized } from '@/i18n';
import { useContent } from '@/store/content';
import { useTheme } from '@/theme';
import { Card, SectionLabel } from '@/ui/Card';
import { PhotoCard } from '@/ui/PhotoCard';
import { Screen } from '@/ui/Screen';
import { RichText, Text } from '@/ui/Text';

export default function RoomScreen() {
  const theme = useTheme();
  const { t } = useTranslation();
  const loc = useLocalized();
  const { room: code } = useLocalSearchParams<{ room: string }>();
  const room = useContent((s) => s.locations.find((l) => l.code === code));
  const setLastRoom = useContent((s) => s.setLastRoom);
  const known = room !== undefined;

  useEffect(() => {
    if (known) setLastRoom(code);
  }, [known, code, setLastRoom]);

  if (!known) return <Redirect href="/guide" />;
  return (
    <Screen title={loc(room.title)}>
      <PhotoCard
        image={isImageKey(room.imageKey) ? room.imageKey : 'house_night'}
        title={loc(room.title)}
        text={loc(room.desc)}
      />
      <SectionLabel>{t('guide.exhibits')}</SectionLabel>
      {room.exhibits.map((exhibit) => (
        <Card key={exhibit.title.ru} style={styles.exhibit}>
          <Text variant="title">{loc(exhibit.title)}</Text>
          <RichText color={theme.textSecondary}>{loc(exhibit.text)}</RichText>
        </Card>
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({ exhibit: { gap: 6, marginBottom: 12 } });
