import { create } from 'zustand';
import type { SyncContent } from '@shared/types';
import { SEED_CONTENT } from '@/content/seed';
import { kvGet, kvSet, loadContent, saveContent } from '@/db';

interface ContentState extends SyncContent {
  lastRoom: string | null;
  setLastRoom: (code: string) => void;
  apply: (content: SyncContent, version: string) => Promise<void>;
  hydrate: () => Promise<void>;
}

export const useContent = create<ContentState>((set) => ({
  ...SEED_CONTENT,
  lastRoom: null,
  setLastRoom: (code) => {
    set({ lastRoom: code });
    void kvSet('last_room', code);
  },
  apply: async (content, version) => {
    await saveContent(content, version);
    set(content);
  },
  hydrate: async () => {
    set({ ...(await loadContent()), lastRoom: await kvGet('last_room') });
  },
}));
