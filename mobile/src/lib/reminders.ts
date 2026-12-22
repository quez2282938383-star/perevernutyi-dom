import { addDays } from '@shared/dates';
import type { TicketDto } from '@shared/types';

export interface Reminder {
  kind: 'tomorrow' | 'ending';
  at: number;
  ticketId: string;
}

const MINUTE_MS = 60_000;
const ENDING_MIN = 10;

/** Какие напоминания поставить: накануне визита в 18:00 и за 10 минут до конца посещения. */
export function planReminders(tickets: TicketDto[], now: number): Reminder[] {
  const plan: Reminder[] = [];
  for (const ticket of tickets) {
    if (ticket.status === 'active') {
      plan.push({ kind: 'tomorrow', at: Date.parse(`${addDays(ticket.visitDate, -1)}T18:00:00+05:00`), ticketId: ticket.id });
    }
    if (ticket.status === 'used' && ticket.redeemedAt !== null && ticket.houseMin !== null && ticket.houseMin > ENDING_MIN) {
      plan.push({ kind: 'ending', at: Date.parse(ticket.redeemedAt) + (ticket.houseMin - ENDING_MIN) * MINUTE_MS, ticketId: ticket.id });
    }
  }
  return plan.filter((r) => r.at > now);
}
