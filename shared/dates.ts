import type { SiteSettings } from './types';

/** Часовой пояс бизнеса — Asia/Aqtau, UTC+5 без перехода на летнее время. */
const AQTAU_OFFSET_MS = 5 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

export const BOOKING_DAYS = 14;

/** Дата «ГГГГ-ММ-ДД» в Актау. */
export function aqtauDate(now: number = Date.now()): string {
  return new Date(now + AQTAU_OFFSET_MS).toISOString().slice(0, 10);
}

/** Время «ЧЧ:ММ» в Актау. */
export function aqtauTime(iso: string): string {
  return new Date(new Date(iso).getTime() + AQTAU_OFFSET_MS).toISOString().slice(11, 16);
}

export function addDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

export function bookingDates(now: number = Date.now()): string[] {
  const today = aqtauDate(now);
  return Array.from({ length: BOOKING_DAYS }, (_, i) => addDays(today, i));
}

/** «2026-12-22» → «22.12.2026» */
export function formatDate(date: string): string {
  const [y, m, d] = date.split('-');
  return `${d}.${m}.${y}`;
}

export type Schedule = Pick<SiteSettings, 'hoursWeekdays' | 'hoursWeekend' | 'closedDates' | 'lastEntryMin'>;

/** «15:00 – 22:00» → минуты от полуночи. Закрытие после полуночи считается следующими сутками. */
export function parseHours(hours: string): { open: number; close: number } | null {
  const match = /^(\d{1,2}):(\d{2})\s*[–—-]\s*(\d{1,2}):(\d{2})$/.exec(hours.trim());
  if (match === null) return null;
  const [h1 = 0, m1 = 0, h2 = 0, m2 = 0] = match.slice(1).map(Number);
  if (h1 > 23 || h2 > 24 || m1 > 59 || m2 > 59) return null;
  const open = h1 * 60 + m1;
  const close = h2 * 60 + m2;
  return { open, close: close <= open ? close + 24 * 60 : close };
}

/** Время окончания записи на сегодня: «21:00». */
export function lastEntryTime(date: string, schedule: Schedule): string | null {
  const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
  const hours = parseHours(weekday === 0 || weekday === 6 ? schedule.hoursWeekend : schedule.hoursWeekdays);
  if (hours === null) return null;
  const at = hours.close - schedule.lastEntryMin;
  return `${String(Math.floor(at / 60)).padStart(2, '0')}:${String(at % 60).padStart(2, '0')}`;
}

export type DateProblem = 'closed' | 'late' | 'range';

/** Почему на дату нельзя записаться. null — можно. */
export function dateProblem(date: string, schedule: Schedule, now: number = Date.now()): DateProblem | null {
  const dates = bookingDates(now);
  if (!dates.includes(date)) return 'range';
  if (schedule.closedDates.includes(date)) return 'closed';
  if (date !== dates[0]) return null;
  const last = lastEntryTime(date, schedule);
  // Гость должен успеть пройти дом до закрытия, иначе билет на сегодня просто сгорит.
  return last !== null && aqtauTime(new Date(now).toISOString()) >= last ? 'late' : null;
}

/** Перенести или отменить билет можно до конца дня накануне визита. */
export function canChangeVisit(visitDate: string, now: number = Date.now()): boolean {
  return visitDate > aqtauDate(now);
}
