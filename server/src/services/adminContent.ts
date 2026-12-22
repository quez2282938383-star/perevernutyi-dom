import { and, asc, count, eq, gte, max } from 'drizzle-orm';
import { aqtauDate } from '../../../shared/dates';
import type { Db } from '../db/client';
import * as s from '../db/schema';
import { ApiError } from '../errors';

/** Всё, что администратор правит в разделах «Цены», «Тексты» и «Расписание». */
export async function loadEditable(db: Db, now: number) {
  const settings = Object.fromEntries((await db.select().from(s.settings)).map((r) => [r.key, r.value]));
  const booked = await db
    .select({ date: s.orders.visitDate, orders: count() })
    .from(s.orders)
    .innerJoin(s.tickets, eq(s.tickets.orderId, s.orders.id))
    .where(and(eq(s.tickets.status, 'active'), gte(s.orders.visitDate, aqtauDate(now))))
    .groupBy(s.orders.visitDate);
  return {
    tariffs: await db
      .select({
        id: s.tariffs.id,
        price: s.tariffs.priceKzt,
        titleRu: s.tariffs.titleRu,
        titleKk: s.tariffs.titleKk,
        subtitleRu: s.tariffs.subtitleRu,
        subtitleKk: s.tariffs.subtitleKk,
        ticketTitleRu: s.tariffs.ticketTitleRu,
        ticketTitleKk: s.tariffs.ticketTitleKk,
      })
      .from(s.tariffs)
      .orderBy(asc(s.tariffs.sort)),
    locations: await db.select().from(s.locations).orderBy(asc(s.locations.sort)),
    exhibits: await db.select().from(s.exhibits).orderBy(asc(s.exhibits.locationId), asc(s.exhibits.sort)),
    faq: await db.select().from(s.faqItems).orderBy(asc(s.faqItems.sort)),
    rules: await db.select().from(s.rules).orderBy(asc(s.rules.sort)),
    settings,
    /** Сколько активных заказов на каждую будущую дату: видно, кого заденет закрытие дня. */
    booked: Object.fromEntries(booked.map((b) => [b.date, b.orders])),
  };
}

/** Поля каждого раздела, которые разрешено менять. */
export const TEXT_FIELDS = {
  tariffs: ['titleRu', 'titleKk', 'subtitleRu', 'subtitleKk', 'ticketTitleRu', 'ticketTitleKk'],
  locations: ['titleRu', 'titleKk', 'shortRu', 'shortKk', 'descRu', 'descKk'],
  exhibits: ['titleRu', 'titleKk', 'textRu', 'textKk'],
  faq: ['qRu', 'qKk', 'aRu', 'aKk'],
  rules: ['bodyRu', 'bodyKk'],
} as const;
export type TextKind = keyof typeof TEXT_FIELDS;

const TABLES = { tariffs: s.tariffs, locations: s.locations, exhibits: s.exhibits, faq: s.faqItems, rules: s.rules } as const;

export async function updateText(db: Db, kind: TextKind, id: number, input: Record<string, string>): Promise<void> {
  const allowed: readonly string[] = TEXT_FIELDS[kind];
  const patch = Object.fromEntries(Object.entries(input).filter(([key]) => allowed.includes(key)));
  if (Object.keys(patch).length === 0) throw new ApiError('VALIDATION');
  const table = TABLES[kind];
  const updated = await db.update(table).set(patch).where(eq(table.id, id)).returning({ id: table.id });
  if (updated.length === 0) throw new ApiError('NOT_FOUND');
}

/** Новая цена действует для новых заказов: в оформленных цена уже записана. */
export async function updatePrice(db: Db, id: number, priceKzt: number): Promise<void> {
  const updated = await db.update(s.tariffs).set({ priceKzt }).where(eq(s.tariffs.id, id)).returning({ id: s.tariffs.id });
  if (updated.length === 0) throw new ApiError('NOT_FOUND');
}

export async function addFaq(db: Db, input: { qRu: string; qKk: string; aRu: string; aKk: string }): Promise<void> {
  const [last] = await db.select({ sort: max(s.faqItems.sort) }).from(s.faqItems);
  await db.insert(s.faqItems).values({ ...input, sort: (last?.sort ?? 0) + 1 });
}

export async function removeFaq(db: Db, id: number): Promise<void> {
  await db.delete(s.faqItems).where(eq(s.faqItems.id, id));
}

export async function saveSettings(db: Db, values: Record<string, string>): Promise<void> {
  await db.transaction(async (tx) => {
    for (const [key, value] of Object.entries(values)) {
      await tx.insert(s.settings).values({ key, value }).onConflictDoUpdate({ target: s.settings.key, set: { value } });
    }
  });
}
