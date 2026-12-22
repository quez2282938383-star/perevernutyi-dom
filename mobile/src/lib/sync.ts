import { api, type ReportPayload } from '@/api';
import { ApiFailure } from '@/api/client';
import { kvGet, kvSet, outboxAdd, outboxDue, outboxPostpone, outboxRemove } from '@/db';
import { useAuth } from '@/store/auth';
import { useContent } from '@/store/content';
import { useTickets } from '@/store/tickets';

const MAX_BACKOFF_MS = 60 * 60 * 1000;

export async function syncTickets(): Promise<void> {
  const { user, hasSession } = useAuth.getState();
  if (user?.role !== 'visitor' || !hasSession) return;
  const { revision } = useTickets.getState();
  await useTickets.getState().replaceAll(await api.myTickets(), revision);
}

async function syncContent(): Promise<void> {
  const response = await api.sync(await kvGet('content_version'));
  if (response.changed) await useContent.getState().apply(response.content, response.version);
}

async function flushOutbox(): Promise<void> {
  for (const row of await outboxDue(Date.now())) {
    try {
      await api.report(JSON.parse(row.payload) as ReportPayload);
      await outboxRemove(row.id);
    } catch (error) {
      if (error instanceof ApiFailure && error.code === 'VALIDATION') {
        await outboxRemove(row.id);
      } else {
        await outboxPostpone(row.id, Date.now() + Math.min(MAX_BACKOFF_MS, 5000 * 2 ** row.attempts));
      }
    }
  }
}

let running: Promise<void> | null = null;

/** Тихая синхронизация: без сети приложение просто работает с тем, что уже есть. */
export function syncAll(): Promise<void> {
  running ??= (async () => {
    const results = await Promise.allSettled([syncTickets(), syncContent()]);
    await flushOutbox();
    if (results.every((r) => r.status === 'fulfilled')) await kvSet('last_sync', new Date().toISOString());
  })()
    .catch(() => undefined)
    .finally(() => {
      running = null;
    });
  return running;
}

/** Возвращает 'sent' либо 'queued', если сети нет. */
export async function sendReport(payload: ReportPayload): Promise<'sent' | 'queued'> {
  try {
    await api.report(payload);
    return 'sent';
  } catch (error) {
    if (!(error instanceof ApiFailure) || !error.isNetwork) throw error;
    await outboxAdd('report', payload);
    return 'queued';
  }
}
