import { create } from 'zustand';
import { normalizeCart, stepCart, type CartQuantities } from '@shared/cart';
import type { DocumentCode, PaymentCode, Tariff } from '@shared/types';
import { loadCart, saveCart, type CartDocument } from '@/db';
import { useContent } from './content';

interface CartState {
  quantities: CartQuantities;
  documents: CartDocument[];
  rulesAccepted: boolean;
  visitDate: string | null;
  payment: PaymentCode;
  step: (tariff: Tariff, direction: 1 | -1) => void;
  setDocumentType: (index: number, type: DocumentCode) => void;
  setDocumentPhoto: (index: number, localUri: string) => void;
  setUploadedKey: (index: number, key: string) => void;
  /** Ключи загрузок принадлежат аккаунту и другому пользователю не подходят. */
  forgetUploads: () => void;
  toggleRules: () => void;
  setVisitDate: (date: string) => void;
  setPayment: (payment: PaymentCode) => void;
  reset: () => void;
  hydrate: () => Promise<void>;
}

const emptyDocument = (): CartDocument => ({ type: 'BIRTHDAY', localUri: null, uploadedKey: null });

function fitDocuments(documents: CartDocument[], count: number): CartDocument[] {
  return Array.from({ length: count }, (_, i) => documents[i] ?? emptyDocument());
}

export const useCart = create<CartState>((set, get) => {
  const persist = () => {
    const { quantities, documents } = get();
    void saveCart(quantities, documents);
  };
  const patchDocument = (index: number, patch: Partial<CartDocument>) => {
    set((s) => ({ documents: s.documents.map((d, i) => (i === index ? { ...d, ...patch } : d)) }));
    persist();
  };

  return {
    quantities: {},
    documents: [],
    rulesAccepted: false,
    visitDate: null,
    payment: 'KASPI_QR',
    step: (tariff, direction) => {
      const { tariffs } = useContent.getState();
      const quantities = stepCart(get().quantities, tariff, direction, tariffs);
      const { documentsRequired } = normalizeCart(quantities, tariffs);
      set((s) => ({ quantities, documents: fitDocuments(s.documents, documentsRequired) }));
      persist();
    },
    setDocumentType: (index, type) => patchDocument(index, { type }),
    setDocumentPhoto: (index, localUri) => patchDocument(index, { localUri, uploadedKey: null }),
    setUploadedKey: (index, uploadedKey) => patchDocument(index, { uploadedKey }),
    forgetUploads: () => {
      set((s) => ({ documents: s.documents.map((d) => ({ ...d, uploadedKey: null })) }));
      persist();
    },
    toggleRules: () => set((s) => ({ rulesAccepted: !s.rulesAccepted })),
    setVisitDate: (visitDate) => set({ visitDate }),
    setPayment: (payment) => set({ payment }),
    reset: () => {
      set({ quantities: {}, documents: [], rulesAccepted: false, visitDate: null });
      persist();
    },
    hydrate: async () => {
      const { tariffs } = useContent.getState();
      const saved = await loadCart();
      const cart = normalizeCart(saved.quantities, tariffs);
      set({ quantities: cart.quantities, documents: fitDocuments(saved.documents, cart.documentsRequired) });
    },
  };
});
