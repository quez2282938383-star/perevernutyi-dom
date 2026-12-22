import type { TicketDto } from '@shared/types';

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

const redeemedAgo = (ticket: TicketDto, now: number): number =>
  ticket.redeemedAt === null ? Infinity : now - Date.parse(ticket.redeemedAt);

/**
 * Какой билет показать на вкладке QR: выбранный вручную, затем тот, по которому
 * идёт посещение, затем ближайший активный, затем недавно использованный.
 */
export function pickTicket<T extends TicketDto>(tickets: T[], selectedId: string | null, now: number): T | null {
  const selected = tickets.find((t) => t.id === selectedId);
  if (selected !== undefined) return selected;
  const visiting = tickets
    .filter((t) => t.status === 'used' && redeemedAgo(t, now) < Math.max(t.houseMin ?? 0, t.tunnelMin ?? 0) * 60_000)
    .sort((a, b) => redeemedAgo(a, now) - redeemedAgo(b, now));
  const active = tickets
    .filter((t) => t.status === 'active')
    .sort((a, b) => a.visitDate.localeCompare(b.visitDate) || a.orderNumber - b.orderNumber);
  const recent = tickets
    .filter((t) => t.status === 'used' && redeemedAgo(t, now) < 3 * HOUR_MS)
    .sort((a, b) => redeemedAgo(a, now) - redeemedAgo(b, now));
  return visiting[0] ?? active[0] ?? recent[0] ?? null;
}

/** Билет, после которого пора один раз показать «Спасибо за визит». */
export function ticketToThank<T extends TicketDto & { thanksShown: boolean }>(tickets: T[], now: number): T | null {
  return (
    tickets.find((t) => {
      const ago = redeemedAgo(t, now);
      return t.status === 'used' && !t.thanksShown && ago >= HOUR_MS && ago < DAY_MS;
    }) ?? null
  );
}
