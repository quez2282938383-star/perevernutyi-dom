import { useTranslation } from 'react-i18next';
import { PAGES } from '@/content/seed';
import { useLocalized } from '@/i18n';
import { BurgundyList, Paragraphs } from '@/screens/AboutBlocks';
import { SectionLabel } from '@/ui/Card';
import { PhotoCard } from '@/ui/PhotoCard';
import { Screen } from '@/ui/Screen';

export default function HouseScreen() {
  const { t } = useTranslation();
  const loc = useLocalized();
  const page = PAGES.house;
  return (
    <Screen title={t('house.title')}>
      <PhotoCard image="house_night" title={loc(page.photoTitle)} text={loc(page.photoText)} />
      <SectionLabel>{t('house.about')}</SectionLabel>
      <Paragraphs items={page.about} />
      <BurgundyList title={page.styleTitle} text={page.styleText} bullets={page.styleBullets} />
    </Screen>
  );
}
