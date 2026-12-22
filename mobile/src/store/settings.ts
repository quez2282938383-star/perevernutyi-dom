import { create } from 'zustand';
import type { Lang } from '@shared/types';
import { kvGet, kvSet } from '@/db';

export type ThemeName = 'dark' | 'light';

interface SettingsState {
  lang: Lang;
  theme: ThemeName;
  setLang: (lang: Lang) => void;
  setTheme: (theme: ThemeName) => void;
  hydrate: () => Promise<void>;
}

/** По умолчанию — русский язык и тёмная тема, как на макете. */
export const useSettings = create<SettingsState>((set) => ({
  lang: 'ru',
  theme: 'dark',
  setLang: (lang) => {
    set({ lang });
    void kvSet('lang', lang);
  },
  setTheme: (theme) => {
    set({ theme });
    void kvSet('theme', theme);
  },
  hydrate: async () => {
    const [lang, theme] = [await kvGet('lang'), await kvGet('theme')];
    set({ lang: lang === 'kk' ? 'kk' : 'ru', theme: theme === 'light' ? 'light' : 'dark' });
  },
}));
