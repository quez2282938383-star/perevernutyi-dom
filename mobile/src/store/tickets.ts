import { create } from 'zustand';
import type { TicketDto } from '@shared/types';
import { clearTickets, loadTickets, markThanksShown, replaceTickets, saveTicket, type CachedTicket } from '@/db';

interface TicketsState {
  tickets: CachedTicket[];
  /** Билет, открытый из истории или только что купленный. */
  selectedId: string | null;
  select: (id: string | null) => void;
  /** Номер изменения: ответ сервера, запрошенный до покупки, не должен стереть новый билет. */
  revision: number;
  put: (ticket: TicketDto) => Promise<void>;
  replaceAll: (tickets: TicketDto[], revision: number) => Promise<void>;
  thanksShown: (id: string) => Promise<void>;
  clear: () => Promise<void>;
  hydrate: () => Promise<void>;
}

export const useTickets = create<TicketsState>((set, get) => ({
  tickets: [],
  selectedId: null,
  revision: 0,
  select: (selectedId) => set({ selectedId }),
  put: async (ticket) => {
    set((s) => ({ revision: s.revision + 1 }));
    await saveTicket(ticket);
    set({ tickets: await loadTickets() });
  },
  replaceAll: async (tickets, revision) => {
    if (get().revision !== revision) return;
    await replaceTickets(tickets);
    set({ tickets: await loadTickets() });
  },
  thanksShown: async (id) => {
    await markThanksShown(id);
    set({ tickets: await loadTickets() });
  },
  clear: async () => {
    set((s) => ({ revision: s.revision + 1, tickets: [], selectedId: null }));
    await clearTickets();
  },
  hydrate: async () => set({ tickets: await loadTickets() }),
}));
