import { Alert } from 'react-native';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { API_URL } from '@/api/client';
import i18n from '@/i18n';
import { useSettings } from '@/store/settings';
import { useContent } from '@/store/content';

/** Пробует ссылки по очереди. Последнюю открывает даже без подтверждения canOpenURL. */
async function openFirst(urls: string[]): Promise<void> {
  for (const [i, url] of urls.entries()) {
    const isLast = i === urls.length - 1;
    const supported = await Linking.canOpenURL(url).catch(() => false);
    if (!supported && !isLast) continue;
    try {
      await Linking.openURL(url);
      return;
    } catch {
      if (isLast) Alert.alert(i18n.t('errors.link'), url.replace(/^tel:/, ''));
    }
  }
}

export const openPhone = () => openFirst([`tel:${useContent.getState().settings.phone}`]);

export const openInstagram = () => {
  const { instagram } = useContent.getState().settings;
  return openFirst([`instagram://user?username=${instagram}`, `https://www.instagram.com/${instagram}/`]);
};

export const openDgis = () => openFirst([useContent.getState().settings.dgisUrl]);

export const openTelegramBot = (bot: string) => openFirst([`tg://resolve?domain=${bot}&start=reset`, `https://t.me/${bot}?start=reset`]);

export const openWhatsApp = (text: string) =>
  openFirst([`https://wa.me/${useContent.getState().settings.whatsapp.replace(/\D/g, '')}?text=${encodeURIComponent(text)}`]);

/** Политика лежит на том же сервере, что и API, и открывается поверх приложения. */
export async function openPrivacy(): Promise<void> {
  const url = `${API_URL.replace(/\/api\/v1$/, '')}/privacy?lang=${useSettings.getState().lang}`;
  await WebBrowser.openBrowserAsync(url).catch(() => openFirst([url]));
}
