import type { TicketDto } from '@shared/types';
import { api } from '@/api';
import { ApiFailure } from '@/api/client';
import { syncAll, syncTickets } from '@/lib/sync';
import { useCart } from '@/store/cart';
import { useTickets } from '@/store/tickets';

const MIN_PROGRESS_MS = 1000;

/** Загружает фото документов, создаёт заказ и сохраняет билет на телефоне. */
export async function checkout({ visitDate, expectedTotal }: { visitDate: string; expectedTotal: number }): Promise<TicketDto> {
  const started = Date.now();
  const { quantities, payment, documents, setUploadedKey } = useCart.getState();

  const uploaded: { type: (typeof documents)[number]['type']; key: string }[] = [];
  for (const [i, doc] of documents.entries()) {
    let key = doc.uploadedKey;
    if (key === null) {
      if (doc.localUri === null) throw new ApiFailure('DOCUMENT_REQUIRED', null);
      key = (await api.uploadDocument(doc.localUri)).key;
      setUploadedKey(i, key);
    }
    uploaded.push({ type: doc.type, key });
  }

  let ticket: TicketDto;
  try {
    ticket = await api.createOrder({ quantities, documents: uploaded, visitDate, paymentMethod: payment, expectedTotal });
  } catch (error) {
    // Ответ мог потеряться уже после оформления: подтягиваем билеты, чтобы их было видно.
    if (error instanceof ApiFailure && error.isNetwork) void syncTickets().catch(() => undefined);
    // Администратор успел поменять цены или расписание: показываем новые.
    if (error instanceof ApiFailure && ['PRICE_CHANGED', 'DATE_CLOSED', 'DATE_LATE'].includes(error.code)) await syncAll();
    throw error;
  }
  await useTickets.getState().put(ticket);
  const rest = MIN_PROGRESS_MS - (Date.now() - started);
  if (rest > 0) await new Promise((resolve) => setTimeout(resolve, rest));
  return ticket;
}
