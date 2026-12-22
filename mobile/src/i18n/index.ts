import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import dayjs from 'dayjs';
import 'dayjs/locale/kk';
import 'dayjs/locale/ru';
import type { Lang, Localized } from '@shared/types';
import { useSettings } from '@/store/settings';
import kk from './kk.json';
import ru from './ru.json';

void i18n.use(initReactI18next).init({
  resources: { ru: { translation: ru }, kk: { translation: kk } },
  lng: 'ru',
  fallbackLng: 'ru',
  interpolation: { escapeValue: false },
});

export function applyLanguage(lang: Lang): void {
  dayjs.locale(lang);
  void i18n.changeLanguage(lang);
}

/** Выбор нужного языка для контента и ошибок сервера. */
export function useLocalized(): (value: Localized) => string {
  const lang = useSettings((s) => s.lang);
  return (value) => value[lang];
}

const WEEKDAYS: Record<Lang, readonly string[]> = {
  ru: ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'],
  kk: ['Жс', 'Дс', 'Сс', 'Ср', 'Бс', 'Жм', 'Сб'],
};

/** «2026-12-24» → «Чт, 24 дек» */
export function shortDate(date: string, lang: Lang): string {
  const day = dayjs(date).locale(lang);
  return `${WEEKDAYS[lang][day.day()]}, ${day.format('D MMM').replace('.', '')}`;
}

export default i18n;
