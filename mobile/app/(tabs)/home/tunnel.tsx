import { useTranslation } from 'react-i18next';
import { PAGES } from '@/content/seed';
import { useLocalized } from '@/i18n';
import { BurgundyList, Paragraphs } from '@/screens/AboutBlocks';
import { SectionLabel } from '@/ui/Card';
import { PhotoCard } from '@/ui/PhotoCard';
import { Screen } from '@/ui/Screen';

export default function TunnelScreen() {
  const { t } = useTranslation();
  const loc = useLocalized();
  const page = PAGES.tunnel;
  return (
    <Screen title={t('tunnel.title')}>
      <PhotoCard image="tunnel" title={loc(page.photoTitle)} text={loc(page.photoText)} />
      <SectionLabel>{t('tunnel.about')}</SectionLabel>
      <Paragraphs items={page.about} />
      <BurgundyList title={page.insideTitle} text={page.insideText} bullets={page.insideBullets} />
    </Screen>
  );
}
