import { randomUUID } from 'node:crypto';
import { and, asc, desc, eq, inArray, lt } from 'drizzle-orm';
import { COMPANION_TITLE } from '../../../shared/content';
import { normalizeCart, type CartQuantities } from '../../../shared/cart';
import { aqtauDate, canChangeVisit, dateProblem } from '../../../shared/dates';
import { hidePhone } from '../../../shared/format';
import {
  DOCUMENT_CODES,
  TARIFF_CODES,
  type AdminTicketDto,
  type AdminTicketItem,
  type DocumentCode,
  type LookupResponse,
  type LookupResult,
  type PaymentCode,
  type TariffCode,
  type TicketDto,
} from '../../../shared/types';
import type { AppConfig } from '../config';
import type { Db, Tx } from '../db/client';
import * as s from '../db/schema';
import { ApiError } from '../errors';
import { listOrders } from './adminLists';
import { loadSchedule, loadTariffs } from './content';
import { paymentProvider } from './payments';
import { createQrToken, randomCode, verifyQrToken } from './qr';
import type { UploadStore } from './uploads';

export interface OrderInput {
  items: CartQuantities;
  documents: { type: DocumentCode; key: string }[];
  visitDate: string;
  paymentMethod: PaymentCode;
  rulesAccepted: boolean;
  /** Сумма, которую видел покупатель: защищает от заказа по устаревшей цене. */
  expectedTotal?: number | undefined;
}

type ScanMethod = 'qr' | 'code';
type ScanResult = LookupResult | 'redeemed';

export class TicketService {
  constructor(
    private readonly db: Db,
    private readonly config: Pick<AppConfig, 'qrSecret' | 'paymentMode'>,
    private readonly uploads: UploadStore,
    private readonly now: () => number = Date.now,
  ) {}

  async createOrder(userId: number, input: OrderInput): Promise<TicketDto> {
    if (!input.rulesAccepted) throw new ApiError('RULES_NOT_ACCEPTED');
    const { tariffs, ids } = await loadTariffs(this.db);
    const cart = normalizeCart(input.items, tariffs);
    if (cart.problem === 'EMPTY') throw new ApiError('CART_EMPTY');
    if (cart.problem === 'GROUP_MIN_10') throw new ApiError('GROUP_MIN_10');
    if (cart.problem !== null) throw new ApiError('VALIDATION');
    if (input.expectedTotal !== undefined && input.expectedTotal !== cart.total) throw new ApiError('PRICE_CHANGED');
    await this.checkDate(input.visitDate);

    const keys = new Set(input.documents.map((d) => d.key));
    if (input.documents.length !== cart.documentsRequired || keys.size !== input.documents.length) {
      throw new ApiError('DOCUMENT_REQUIRED');
    }
    for (const key of keys) {
      if (!(await this.uploads.belongsTo(key, userId))) throw new ApiError('DOCUMENT_REQUIRED');
    }

    await this.expireOld();
    const ticketId = await this.db.transaction(async (tx) => {
      const [method] = await tx.select().from(s.paymentMethods).where(eq(s.paymentMethods.code, input.paymentMethod));
      if (method === undefined || !method.isActive) throw new ApiError('VALIDATION');

      const [order] = await tx
        .insert(s.orders)
        .values({
          userId,
          visitDate: input.visitDate,
          paymentMethodId: method.id,
          totalKzt: cart.total,
          rulesAcceptedAt: new Date(this.now()),
        })
        .returning();
      if (order === undefined) throw new ApiError('INTERNAL');

      const itemRows = await tx
        .insert(s.orderItems)
        .values(
          cart.lines.map((line) => {
            const tariffId = ids.get(line.code);
            if (tariffId === undefined) throw new ApiError('INTERNAL');
            return {
              orderId: order.id,
              tariffId,
              quantity: line.qty,
              unitPriceKzt: line.unitPrice,
              isCompanion: line.isCompanion,
            };
          }),
        )
        .returning();

      if (input.documents.length > 0) {
        const types = await tx.select().from(s.documentTypes);
        const benefitItem = itemRows.find((r) => r.tariffId === ids.get('HOUSE_BENEFIT'));
        if (benefitItem === undefined) throw new ApiError('INTERNAL');
        const used = await tx
          .select({ id: s.discountDocuments.id })
          .from(s.discountDocuments)
          .where(inArray(s.discountDocuments.fileKey, [...keys]));
        if (used.length > 0) throw new ApiError('DOCUMENT_REQUIRED');
        await tx.insert(s.discountDocuments).values(
          input.documents.map((d) => {
            const type = types.find((t) => t.code === d.type);
            if (type === undefined) throw new ApiError('VALIDATION');
            return { orderItemId: benefitItem.id, documentTypeId: type.id, fileKey: d.key };
          }),
        );
      }

      const payment = await paymentProvider(this.config.paymentMode, input.paymentMethod).createPayment({
        orderId: order.id,
        orderNumber: order.number,
        amountKzt: cart.total,
      });
      if (payment.state === 'failed') throw new ApiError('PAYMENT_NOT_CONFIGURED');
      if (payment.state === 'paid') {
        await tx.update(s.orders).set({ status: 'paid', paidAt: new Date(this.now()) }).where(eq(s.orders.id, order.id));
      }

      return this.insertTicket(tx, order.id, input.visitDate);
    });

    const [ticket] = await this.loadTickets({ ticketId });
    if (ticket === undefined) throw new ApiError('INTERNAL');
    return ticket;
  }

  private async checkDate(date: string): Promise<void> {
    const problem = dateProblem(date, await loadSchedule(this.db), this.now());
    if (problem === null) return;
    throw new ApiError(problem === 'closed' ? 'DATE_CLOSED' : problem === 'late' ? 'DATE_LATE' : 'VISIT_DATE_INVALID');
  }

  /** Билет, который посетитель ещё вправе изменить. Строка заблокирована до конца транзакции. */
  private async changeable(tx: Tx, userId: number, ticketId: string) {
    const [ticket] = await tx.select().from(s.tickets).where(eq(s.tickets.id, ticketId)).for('update');
    const [order] =
      ticket === undefined
        ? []
        : await tx.select().from(s.orders).where(and(eq(s.orders.id, ticket.orderId), eq(s.orders.userId, userId)));
    if (ticket === undefined || order === undefined) throw new ApiError('NOT_FOUND');
    if (ticket.status !== 'active') throw new ApiError('TICKET_INACTIVE');
    if (!canChangeVisit(order.visitDate, this.now())) throw new ApiError('CHANGE_TOO_LATE');
    return { ticket, order };
  }

  async reschedule(userId: number, ticketId: string, visitDate: string): Promise<TicketDto> {
    await this.expireOld();
    await this.checkDate(visitDate);
    await this.db.transaction(async (tx) => {
      const { ticket, order } = await this.changeable(tx, userId, ticketId);
      await tx.update(s.orders).set({ visitDate }).where(eq(s.orders.id, order.id));
      const qrToken = createQrToken({ t: ticket.id, c: ticket.code, d: visitDate }, this.config.qrSecret);
      await tx.update(s.tickets).set({ qrToken }).where(eq(s.tickets.id, ticket.id));
    });
    return this.getForUser(userId, ticketId);
  }

  async cancel(userId: number, ticketId: string): Promise<TicketDto> {
    await this.expireOld();
    await this.db.transaction(async (tx) => {
      const { ticket, order } = await this.changeable(tx, userId, ticketId);
      if (order.status === 'paid') throw new ApiError('CANCEL_PAID');
      await tx.update(s.orders).set({ status: 'cancelled' }).where(eq(s.orders.id, order.id));
      await tx.update(s.tickets).set({ status: 'cancelled' }).where(eq(s.tickets.id, ticket.id));
    });
    return this.getForUser(userId, ticketId);
  }

  private async insertTicket(tx: Tx, orderId: string, visitDate: string): Promise<string> {
    const id = randomUUID();
    for (let attempt = 0; attempt < 20; attempt++) {
      const code = randomCode();
      const inserted = await tx
        .insert(s.tickets)
        .values({ id, orderId, code, qrToken: createQrToken({ t: id, c: code, d: visitDate }, this.config.qrSecret) })
        .onConflictDoNothing()
        .returning({ id: s.tickets.id });
      if (inserted.length > 0) return id;
    }
    throw new ApiError('INTERNAL');
  }

  async refresh(): Promise<void> {
    await this.expireOld();
  }

  /** Непогашенные билеты с прошедшей датой визита становятся истёкшими. */
  private async expireOld(): Promise<void> {
    const past = this.db
      .select({ id: s.orders.id })
      .from(s.orders)
      .where(lt(s.orders.visitDate, aqtauDate(this.now())));
    await this.db
      .update(s.tickets)
      .set({ status: 'expired' })
      .where(and(eq(s.tickets.status, 'active'), inArray(s.tickets.orderId, past)));
  }

  async listForUser(userId: number): Promise<TicketDto[]> {
    await this.expireOld();
    return this.loadTickets({ userId });
  }

  async getForUser(userId: number, ticketId: string): Promise<TicketDto> {
    await this.expireOld();
    const [ticket] = await this.loadTickets({ userId, ticketId });
    if (ticket === undefined) throw new ApiError('NOT_FOUND');
    return ticket;
  }

  private async loadTickets(filter: { userId?: number; ticketId?: string }): Promise<TicketDto[]> {
    const rows = await this.db
      .select({ ticket: s.tickets, order: s.orders, payment: s.paymentMethods.title })
      .from(s.tickets)
      .innerJoin(s.orders, eq(s.tickets.orderId, s.orders.id))
      .innerJoin(s.paymentMethods, eq(s.orders.paymentMethodId, s.paymentMethods.id))
      .where(
        and(
          filter.userId === undefined ? undefined : eq(s.orders.userId, filter.userId),
          filter.ticketId === undefined ? undefined : eq(s.tickets.id, filter.ticketId),
        ),
      )
      .orderBy(desc(s.orders.number));
    const items = await this.loadItems(rows.map((r) => r.order.id));

    return rows.map(({ ticket, order, payment }) => {
      const own = items.get(order.id) ?? [];
      const duration = (code: 'HOUSE' | 'TUNNEL') => own.find((i) => i.attraction === code)?.durationMin ?? null;
      return {
        id: ticket.id,
        orderNumber: order.number,
        code: ticket.code,
        qrToken: ticket.qrToken,
        status: ticket.status,
        visitDate: order.visitDate,
        totalKzt: order.totalKzt,
        paymentTitle: payment,
        paid: order.status === 'paid',
        redeemedAt: ticket.redeemedAt?.toISOString() ?? null,
        houseMin: duration('HOUSE'),
        tunnelMin: duration('TUNNEL'),
        items: own.map(({ tariffCode, title, qty, unitPrice, isCompanion }) => ({
          tariffCode,
          title,
          qty,
          unitPrice,
          isCompanion,
        })),
      };
    });
  }

  private async loadItems(orderIds: string[]): Promise<Map<string, AdminTicketItem[]>> {
    const result = new Map<string, AdminTicketItem[]>();
    if (orderIds.length === 0) return result;
    const rows = await this.db
      .select({ item: s.orderItems, tariff: s.tariffs, attraction: s.attractions })
      .from(s.orderItems)
      .innerJoin(s.tariffs, eq(s.orderItems.tariffId, s.tariffs.id))
      .leftJoin(s.attractions, eq(s.tariffs.attractionId, s.attractions.id))
      .where(inArray(s.orderItems.orderId, orderIds))
      .orderBy(asc(s.orderItems.id));
    for (const { item, tariff, attraction } of rows) {
      const list = result.get(item.orderId) ?? [];
      list.push({
        tariffCode: toTariffCode(tariff.code),
        title: item.isCompanion ? COMPANION_TITLE : { ru: tariff.ticketTitleRu, kk: tariff.ticketTitleKk },
        qty: item.quantity,
        unitPrice: item.unitPriceKzt,
        isCompanion: item.isCompanion,
        attraction: attraction?.code === 'HOUSE' || attraction?.code === 'TUNNEL' ? attraction.code : null,
        durationMin: attraction?.durationMin ?? null,
        requiresDocument: tariff.requiresDocument,
      });
      result.set(item.orderId, list);
    }
    return result;
  }

  // ---------- Касса ----------

  async lookup(cashierId: number, query: { qrToken: string } | { code: string }): Promise<LookupResponse> {
    await this.expireOld();
    const method: ScanMethod = 'qrToken' in query ? 'qr' : 'code';
    let ticketId: string | null;

    if ('qrToken' in query) {
      const payload = verifyQrToken(query.qrToken, this.config.qrSecret);
      if (payload === null) {
        await this.log(cashierId, null, method, 'invalid');
        return { result: 'invalid', ticket: null };
      }
      ticketId = payload.t;
    } else {
      // Код уникален среди активных; иначе показываем последний билет с таким кодом.
      const rows = await this.db
        .select({ id: s.tickets.id, status: s.tickets.status })
        .from(s.tickets)
        .innerJoin(s.orders, eq(s.tickets.orderId, s.orders.id))
        .where(eq(s.tickets.code, query.code))
        .orderBy(desc(s.orders.number));
      ticketId = (rows.find((r) => r.status === 'active') ?? rows[0])?.id ?? null;
    }

    const found = ticketId === null ? null : await this.loadAdminTicket(ticketId);
    if (found === null) {
      await this.log(cashierId, null, method, 'not_found');
      return { result: 'not_found', ticket: null };
    }
    const result = this.stateOf(found.status, found.ticket.visitDate);
    await this.log(cashierId, found.ticket.id, method, result);
    return { result, ticket: found.ticket };
  }

  /** Заказы для страницы администратора. */
  async listOrders(filter: Parameters<typeof listOrders>[1]) {
    await this.expireOld();
    return listOrders(this.db, filter, this.now());
  }

  private stateOf(status: TicketDto['status'], visitDate: string): LookupResult {
    if (status === 'used') return 'already_used';
    if (status === 'cancelled') return 'invalid';
    if (status === 'expired' || visitDate !== aqtauDate(this.now())) return 'wrong_date';
    return 'valid';
  }

  private async log(cashierId: number, ticketId: string | null, method: ScanMethod, result: ScanResult) {
    await this.db.insert(s.ticketScans).values({ cashierId, ticketId, method, result });
  }

  private async loadAdminTicket(
    ticketId: string,
  ): Promise<{ status: TicketDto['status']; ticket: AdminTicketDto } | null> {
    const [row] = await this.db
      .select({ ticket: s.tickets, order: s.orders, payment: s.paymentMethods.title, phone: s.users.phone })
      .from(s.tickets)
      .innerJoin(s.orders, eq(s.tickets.orderId, s.orders.id))
      .innerJoin(s.paymentMethods, eq(s.orders.paymentMethodId, s.paymentMethods.id))
      .innerJoin(s.users, eq(s.orders.userId, s.users.id))
      .where(eq(s.tickets.id, ticketId));
    if (row === undefined) return null;
    const items = (await this.loadItems([row.order.id])).get(row.order.id) ?? [];
    const documents = await this.db
      .select({ doc: s.discountDocuments, type: s.documentTypes })
      .from(s.discountDocuments)
      .innerJoin(s.orderItems, eq(s.discountDocuments.orderItemId, s.orderItems.id))
      .innerJoin(s.documentTypes, eq(s.discountDocuments.documentTypeId, s.documentTypes.id))
      .where(eq(s.orderItems.orderId, row.order.id))
      .orderBy(asc(s.discountDocuments.id));

    return {
      status: row.ticket.status,
      ticket: {
        id: row.ticket.id,
        orderNumber: row.order.number,
        phoneMasked: hidePhone(row.phone),
        paymentTitle: row.payment,
        paid: row.order.status === 'paid',
        totalKzt: row.order.totalKzt,
        visitDate: row.order.visitDate,
        redeemedAt: row.ticket.redeemedAt?.toISOString() ?? null,
        items,
        documents: documents.map(({ doc, type }) => ({
          id: doc.id,
          type: DOCUMENT_CODES.find((c) => c === type.code) ?? 'BIRTHDAY',
          title: { ru: type.titleRu, kk: type.titleKk },
          status: doc.status,
        })),
      },
    };
  }

  /** Кассир принял деньги. Повторное нажатие ничего не меняет. */
  async markPaid(cashierId: number, ticketId: string): Promise<void> {
    await this.db.transaction(async (tx) => {
      const [ticket] = await tx.select().from(s.tickets).where(eq(s.tickets.id, ticketId)).for('update');
      if (ticket === undefined) throw new ApiError('NOT_FOUND');
      const [order] = await tx.select().from(s.orders).where(eq(s.orders.id, ticket.orderId));
      if (order === undefined) throw new ApiError('INTERNAL');
      if (this.stateOf(ticket.status, order.visitDate) !== 'valid') throw new ApiError('TICKET_INACTIVE');
      if (order.status === 'paid') return;
      await tx
        .update(s.orders)
        .set({ status: 'paid', paidAt: new Date(this.now()), paidBy: cashierId })
        .where(eq(s.orders.id, order.id));
    });
  }

  async confirmDocument(cashierId: number, documentId: number): Promise<void> {
    const updated = await this.db
      .update(s.discountDocuments)
      .set({ status: 'confirmed', confirmedBy: cashierId, confirmedAt: new Date(this.now()) })
      .where(eq(s.discountDocuments.id, documentId))
      .returning({ id: s.discountDocuments.id });
    if (updated.length === 0) throw new ApiError('NOT_FOUND');
  }

  async documentFile(documentId: number): Promise<string> {
    const [doc] = await this.db.select().from(s.discountDocuments).where(eq(s.discountDocuments.id, documentId));
    if (doc === undefined) throw new ApiError('NOT_FOUND');
    return doc.fileKey;
  }

  /**
   * Погашение под блокировкой строки: из двух одновременных запросов
   * второй увидит уже использованный билет.
   */
  async redeem(cashierId: number, ticketId: string, method: ScanMethod): Promise<{ redeemedAt: string }> {
    await this.expireOld();
    const outcome = await this.db.transaction(async (tx): Promise<{ redeemedAt: string } | ApiError> => {
      const scan = (result: ScanResult) => tx.insert(s.ticketScans).values({ cashierId, ticketId, method, result });
      const [ticket] = await tx.select().from(s.tickets).where(eq(s.tickets.id, ticketId)).for('update');
      if (ticket === undefined) {
        await tx.insert(s.ticketScans).values({ cashierId, ticketId: null, method, result: 'not_found' });
        return new ApiError('NOT_FOUND');
      }
      const [order] = await tx.select().from(s.orders).where(eq(s.orders.id, ticket.orderId));
      if (order === undefined) return new ApiError('INTERNAL');

      const state = this.stateOf(ticket.status, order.visitDate);
      if (state !== 'valid') {
        await scan(state);
        if (state === 'already_used') {
          return new ApiError('ALREADY_USED', { redeemedAt: ticket.redeemedAt?.toISOString() ?? '' });
        }
        return new ApiError(state === 'wrong_date' ? 'WRONG_DATE' : 'TICKET_INACTIVE');
      }

      const pending = await tx
        .select({ id: s.discountDocuments.id })
        .from(s.discountDocuments)
        .innerJoin(s.orderItems, eq(s.discountDocuments.orderItemId, s.orderItems.id))
        .where(and(eq(s.orderItems.orderId, order.id), eq(s.discountDocuments.status, 'attached')));
      if (pending.length > 0) {
        await scan('valid');
        return new ApiError('DOCUMENT_NOT_CONFIRMED');
      }

      if (order.status !== 'paid') {
        await scan('valid');
        return new ApiError('NOT_PAID');
      }

      const redeemedAt = new Date(this.now());
      await tx
        .update(s.tickets)
        .set({ status: 'used', redeemedAt, redeemedBy: cashierId })
        .where(eq(s.tickets.id, ticketId));
      await scan('redeemed');
      return { redeemedAt: redeemedAt.toISOString() };
    });
    if (outcome instanceof ApiError) throw outcome;
    return outcome;
  }
}

function toTariffCode(code: string): TariffCode {
  const known = TARIFF_CODES.find((c) => c === code);
  if (known === undefined) throw new ApiError('INTERNAL');
  return known;
}
