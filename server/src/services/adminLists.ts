import { and, asc, desc, eq, ilike, inArray, or, sql, type SQL } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { aqtauDate } from '../../../shared/dates';
import { displayPhone, hidePhone } from '../../../shared/format';
import type { TicketStatus } from '../../../shared/types';
import type { Db } from '../db/client';
import * as s from '../db/schema';

const PAGE_SIZE = 30;

/** Знаки % и _ в поиске — обычные символы, а не шаблон. */
export const contains = (text: string) => `%${text.replace(/[\\%_]/g, '\\$&')}%`;

function searchFilter(q: string): SQL | undefined {
  const digits = q.replace(/\D/g, '');
  // «8 700…» и «+7 700…» — один и тот же номер.
  const phone = digits.length === 11 && digits.startsWith('8') ? digits.slice(1) : digits;
  const onlyNumber = digits !== '' && /^[\d\s#+()-]*(АКТ)?$/i.test(q);
  if (!onlyNumber) return ilike(s.users.name, contains(q));
  return or(
    digits.length <= 9 ? eq(s.orders.number, Number(digits)) : undefined,
    eq(s.tickets.code, digits),
    phone.length >= 4 ? ilike(s.users.phone, contains(phone)) : undefined,
  );
}

export async function listOrders(
  db: Db,
  { q, status, offset }: { q: string; status: TicketStatus | undefined; offset: number },
  now: number,
) {
  const cashier = alias(s.users, 'cashier');
  const rows = await db
    .select({
      id: s.orders.id,
      number: s.orders.number,
      name: s.users.name,
      phone: s.users.phone,
      visitDate: s.orders.visitDate,
      totalKzt: s.orders.totalKzt,
      createdAt: s.orders.createdAt,
      orderStatus: s.orders.status,
      paymentTitle: s.paymentMethods.title,
      code: s.tickets.code,
      status: s.tickets.status,
      redeemedAt: s.tickets.redeemedAt,
      redeemedBy: cashier.name,
    })
    .from(s.orders)
    .innerJoin(s.users, eq(s.orders.userId, s.users.id))
    .innerJoin(s.tickets, eq(s.tickets.orderId, s.orders.id))
    .innerJoin(s.paymentMethods, eq(s.orders.paymentMethodId, s.paymentMethods.id))
    .leftJoin(cashier, eq(s.tickets.redeemedBy, cashier.id))
    .where(and(q === '' ? undefined : searchFilter(q), status === undefined ? undefined : eq(s.tickets.status, status)))
    .orderBy(desc(s.orders.number))
    .limit(PAGE_SIZE + 1)
    .offset(offset);
  const shown = rows.slice(0, PAGE_SIZE);

  const items =
    shown.length === 0
      ? []
      : await db
          .select({ item: s.orderItems, title: s.tariffs.ticketTitleRu })
          .from(s.orderItems)
          .innerJoin(s.tariffs, eq(s.orderItems.tariffId, s.tariffs.id))
          .where(
            inArray(
              s.orderItems.orderId,
              shown.map((r) => r.id),
            ),
          )
          .orderBy(asc(s.orderItems.id));

  const [today] = await db
    .select({
      orders: sql<number>`count(*) filter (where ${s.tickets.status} <> 'cancelled')`.mapWith(Number),
      used: sql<number>`count(*) filter (where ${s.tickets.status} = 'used')`.mapWith(Number),
      paidKzt: sql<number>`coalesce(sum(${s.orders.totalKzt}) filter (where ${s.orders.status} = 'paid'), 0)`.mapWith(Number),
    })
    .from(s.orders)
    .innerJoin(s.tickets, eq(s.tickets.orderId, s.orders.id))
    .where(eq(s.orders.visitDate, aqtauDate(now)));

  return {
    more: rows.length > PAGE_SIZE,
    today: today ?? { orders: 0, used: 0, paidKzt: 0 },
    items: shown.map(({ id, phone, orderStatus, ...row }) => ({
      ...row,
      paid: orderStatus === 'paid',
      // У удалённых аккаунтов номера больше нет.
      phoneMasked: phone.startsWith('+') ? hidePhone(phone) : 'номер удалён',
      items: items
        .filter(({ item }) => item.orderId === id)
        .map(({ item, title }) => ({ title: item.isCompanion ? 'Сопровождающий (18+)' : title, qty: item.quantity })),
    })),
  };
}

/** Телефон здесь полный: он нужен, чтобы ответить написавшему. */
export async function listReports(db: Db, offset: number) {
  const rows = await db
    .select({
      title: s.errorReports.title,
      body: s.errorReports.body,
      meta: s.errorReports.meta,
      createdAt: s.errorReports.createdAt,
      name: s.users.name,
      phone: s.users.phone,
    })
    .from(s.errorReports)
    .leftJoin(s.users, eq(s.errorReports.userId, s.users.id))
    .orderBy(desc(s.errorReports.id))
    .limit(PAGE_SIZE + 1)
    .offset(offset);
  return {
    more: rows.length > PAGE_SIZE,
    items: rows.slice(0, PAGE_SIZE).map((r) => ({ ...r, phone: r.phone === null ? null : displayPhone(r.phone) })),
  };
}
