import { alias } from 'drizzle-orm/pg-core';
import { and, asc, eq, gte, lte, sql } from 'drizzle-orm';
import writeXlsx from 'write-excel-file/node';
import { aqtauDate, aqtauTime, formatDate } from '../../../shared/dates';
import { displayPhone, formatOrderNumber } from '../../../shared/format';
import type { Db } from '../db/client';
import * as s from '../db/schema';

export interface Period {
  from: string;
  to: string;
}

const STATUS = { active: 'Активен', used: 'Использован', expired: 'Не пришли', cancelled: 'Отменён' } as const;

/** Показатели по дням визита. */
export async function dailyStats(db: Db, { from, to }: Period) {
  const quantity = db
    .select({ orderId: s.orderItems.orderId, qty: sql<number>`sum(${s.orderItems.quantity})`.as('qty') })
    .from(s.orderItems)
    .innerJoin(s.tariffs, eq(s.orderItems.tariffId, s.tariffs.id))
    .innerJoin(s.tariffGroups, eq(s.tariffs.groupId, s.tariffGroups.id))
    .where(eq(s.tariffGroups.code, 'TICKETS'))
    .groupBy(s.orderItems.orderId)
    .as('quantity');
  const num = (query: ReturnType<typeof sql>) => sql<number>`coalesce(${query}, 0)`.mapWith(Number);
  return db
    .select({
      date: s.orders.visitDate,
      orders: num(sql`count(*) filter (where ${s.tickets.status} <> 'cancelled')`),
      tickets: num(sql`sum(${quantity.qty}) filter (where ${s.tickets.status} <> 'cancelled')`),
      used: num(sql`count(*) filter (where ${s.tickets.status} = 'used')`),
      missed: num(sql`count(*) filter (where ${s.tickets.status} = 'expired')`),
      cancelled: num(sql`count(*) filter (where ${s.tickets.status} = 'cancelled')`),
      paidKzt: num(sql`sum(${s.orders.totalKzt}) filter (where ${s.orders.status} = 'paid')`),
    })
    .from(s.orders)
    .innerJoin(s.tickets, eq(s.tickets.orderId, s.orders.id))
    .leftJoin(quantity, eq(quantity.orderId, s.orders.id))
    .where(and(gte(s.orders.visitDate, from), lte(s.orders.visitDate, to)))
    .groupBy(s.orders.visitDate)
    .orderBy(asc(s.orders.visitDate));
}

const moment = (date: Date | null) =>
  date === null ? '' : `${formatDate(aqtauDate(date.getTime()))} ${aqtauTime(date.toISOString())}`;

/** Книга Excel: лист с заказами и лист с итогами по дням. */
export async function exportXlsx(db: Db, period: Period): Promise<Buffer> {
  const cashier = alias(s.users, 'cashier');
  const rows = await db
    .select({
      id: s.orders.id,
      number: s.orders.number,
      createdAt: s.orders.createdAt,
      visitDate: s.orders.visitDate,
      status: s.tickets.status,
      name: s.users.name,
      phone: s.users.phone,
      total: s.orders.totalKzt,
      paid: s.orders.status,
      payment: s.paymentMethods.title,
      redeemedAt: s.tickets.redeemedAt,
      cashier: cashier.name,
    })
    .from(s.orders)
    .innerJoin(s.users, eq(s.orders.userId, s.users.id))
    .innerJoin(s.tickets, eq(s.tickets.orderId, s.orders.id))
    .innerJoin(s.paymentMethods, eq(s.orders.paymentMethodId, s.paymentMethods.id))
    .leftJoin(cashier, eq(s.tickets.redeemedBy, cashier.id))
    .where(and(gte(s.orders.visitDate, period.from), lte(s.orders.visitDate, period.to)))
    .orderBy(asc(s.orders.visitDate), asc(s.orders.number));
  const items = await db
    .select({ orderId: s.orderItems.orderId, qty: s.orderItems.quantity, title: s.tariffs.ticketTitleRu, companion: s.orderItems.isCompanion })
    .from(s.orderItems)
    .innerJoin(s.tariffs, eq(s.orderItems.tariffId, s.tariffs.id))
    .innerJoin(s.orders, eq(s.orderItems.orderId, s.orders.id))
    .where(and(gte(s.orders.visitDate, period.from), lte(s.orders.visitDate, period.to)))
    .orderBy(asc(s.orderItems.id));
  const contents = new Map<string, string[]>();
  for (const i of items) {
    contents.set(i.orderId, [...(contents.get(i.orderId) ?? []), `${i.companion ? 'Сопровождающий (18+)' : i.title} × ${i.qty}`]);
  }

  const head = (titles: string[]) => titles.map((value) => ({ value, fontWeight: 'bold' as const }));
  const text = (value: string) => ({ value, type: String });
  const number = (value: number) => ({ value, type: Number, format: '#,##0' });

  const orders = [
    head(['Заказ', 'Дата визита', 'Статус', 'Имя', 'Телефон', 'Состав', 'Сумма, ₸', 'Оплачен', 'Способ оплаты', 'Оформлен', 'Вход', 'Кассир']),
    ...rows.map((r) => [
      text(formatOrderNumber(r.number)),
      text(formatDate(r.visitDate)),
      text(STATUS[r.status]),
      text(r.name),
      text(r.phone.startsWith('+') ? displayPhone(r.phone) : 'удалён'),
      text((contents.get(r.id) ?? []).join(', ')),
      number(r.total),
      text(r.paid === 'paid' ? 'Да' : 'Нет'),
      text(r.payment),
      text(moment(r.createdAt)),
      text(moment(r.redeemedAt)),
      text(r.cashier ?? ''),
    ]),
  ];
  const days = await dailyStats(db, period);
  const total = (key: 'orders' | 'tickets' | 'used' | 'missed' | 'cancelled' | 'paidKzt') => days.reduce((sum, d) => sum + d[key], 0);
  const byDay = [
    head(['Дата визита', 'Заказов', 'Билетов', 'Пришли', 'Не пришли', 'Отменены', 'Получено, ₸']),
    ...days.map((d) => [text(formatDate(d.date)), ...[d.orders, d.tickets, d.used, d.missed, d.cancelled, d.paidKzt].map(number)]),
    [
      { value: 'Итого', fontWeight: 'bold' as const },
      ...(['orders', 'tickets', 'used', 'missed', 'cancelled', 'paidKzt'] as const).map((k) => ({ ...number(total(k)), fontWeight: 'bold' as const })),
    ],
  ];
  return writeXlsx([
    { sheet: 'Заказы', data: orders, stickyRowsCount: 1, columns: [14, 13, 14, 20, 20, 50, 12, 10, 16, 18, 18, 16].map((width) => ({ width })) },
    { sheet: 'По дням', data: byDay, stickyRowsCount: 1, columns: [14, 10, 10, 10, 12, 11, 14].map((width) => ({ width })) },
  ]).toBuffer();
}
