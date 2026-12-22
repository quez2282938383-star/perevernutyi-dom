import { sql } from 'drizzle-orm';
import {
  boolean,
  char,
  check,
  date,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

const timestamptz = (name: string) => timestamp(name, { withTimezone: true, mode: 'date' });

export const orderStatus = pgEnum('order_status', ['pending', 'paid', 'cancelled']);
export const ticketStatus = pgEnum('ticket_status', ['active', 'used', 'expired', 'cancelled']);
export const documentStatus = pgEnum('document_status', ['attached', 'confirmed']);
export const scanMethod = pgEnum('scan_method', ['qr', 'code']);
export const scanResult = pgEnum('scan_result', [
  'redeemed',
  'valid',
  'already_used',
  'not_found',
  'invalid',
  'wrong_date',
]);

export const roles = pgTable('roles', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  titleRu: text('title_ru').notNull(),
  titleKk: text('title_kk').notNull(),
});

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  phone: text('phone').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  avatarKey: text('avatar_key'),
  roleId: integer('role_id')
    .notNull()
    .references(() => roles.id),
  pdConsentAt: timestamptz('pd_consent_at').notNull(),
  failedLogins: integer('failed_logins').notNull().default(0),
  lockedUntil: timestamptz('locked_until'),
  /** Уволенный сотрудник: вход закрыт, история погашений сохраняется. */
  disabledAt: timestamptz('disabled_at'),
  createdAt: timestamptz('created_at').notNull().defaultNow(),
  updatedAt: timestamptz('updated_at').notNull().defaultNow(),
});

export const refreshTokens = pgTable('refresh_tokens', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  tokenHash: text('token_hash').notNull().unique(),
  expiresAt: timestamptz('expires_at').notNull(),
  revokedAt: timestamptz('revoked_at'),
});

/** Одноразовые коды восстановления пароля. Хранится только хеш. */
export const passwordResets = pgTable('password_resets', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  codeHash: text('code_hash').notNull(),
  attempts: integer('attempts').notNull().default(0),
  expiresAt: timestamptz('expires_at').notNull(),
  createdAt: timestamptz('created_at').notNull().defaultNow(),
});

export const pushTokens = pgTable('push_tokens', {
  token: text('token').primaryKey(),
  userId: integer('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  createdAt: timestamptz('created_at').notNull().defaultNow(),
});

/** Служебные настройки, которые нельзя отдавать приложению: например, ключ Telegram-бота. */
export const appConfig = pgTable('app_config', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
});

export const attractions = pgTable('attractions', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  titleRu: text('title_ru').notNull(),
  titleKk: text('title_kk').notNull(),
  minAge: integer('min_age').notNull(),
  durationMin: integer('duration_min').notNull(),
});

export const tariffGroups = pgTable('tariff_groups', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  titleRu: text('title_ru').notNull(),
  titleKk: text('title_kk').notNull(),
  sort: integer('sort').notNull(),
});

export const tariffs = pgTable(
  'tariffs',
  {
    id: serial('id').primaryKey(),
    code: text('code').notNull().unique(),
    groupId: integer('group_id')
      .notNull()
      .references(() => tariffGroups.id),
    attractionId: integer('attraction_id').references(() => attractions.id),
    titleRu: text('title_ru').notNull(),
    titleKk: text('title_kk').notNull(),
    subtitleRu: text('subtitle_ru'),
    subtitleKk: text('subtitle_kk'),
    ticketTitleRu: text('ticket_title_ru').notNull(),
    ticketTitleKk: text('ticket_title_kk').notNull(),
    priceKzt: integer('price_kzt').notNull(),
    priceSuffixRu: text('price_suffix_ru'),
    priceSuffixKk: text('price_suffix_kk'),
    minQty: integer('min_qty').notNull().default(0),
    freeCompanion: boolean('free_companion').notNull().default(false),
    requiresDocument: boolean('requires_document').notNull().default(false),
    requiresHouse: boolean('requires_house').notNull().default(false),
    badgeRu: text('badge_ru'),
    badgeKk: text('badge_kk'),
    sort: integer('sort').notNull(),
    isActive: boolean('is_active').notNull().default(true),
  },
  (t) => [check('tariffs_price_check', sql`${t.priceKzt} >= 0`)],
);

export const paymentMethods = pgTable('payment_methods', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  title: text('title').notNull(),
  sort: integer('sort').notNull(),
  isActive: boolean('is_active').notNull().default(true),
});

export const documentTypes = pgTable('document_types', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  titleRu: text('title_ru').notNull(),
  titleKk: text('title_kk').notNull(),
});

export const orders = pgTable(
  'orders',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    number: integer('number').notNull().unique().generatedAlwaysAsIdentity({ startWith: 2048 }),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id),
    visitDate: date('visit_date', { mode: 'string' }).notNull(),
    paymentMethodId: integer('payment_method_id')
      .notNull()
      .references(() => paymentMethods.id),
    status: orderStatus('status').notNull().default('pending'),
    totalKzt: integer('total_kzt').notNull(),
    rulesAcceptedAt: timestamptz('rules_accepted_at').notNull(),
    paidAt: timestamptz('paid_at'),
    /** Сотрудник, принявший деньги на кассе. */
    paidBy: integer('paid_by').references(() => users.id),
    createdAt: timestamptz('created_at').notNull().defaultNow(),
  },
  (t) => [index('orders_user_idx').on(t.userId)],
);

export const orderItems = pgTable(
  'order_items',
  {
    id: serial('id').primaryKey(),
    orderId: uuid('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    tariffId: integer('tariff_id')
      .notNull()
      .references(() => tariffs.id),
    quantity: integer('quantity').notNull(),
    unitPriceKzt: integer('unit_price_kzt').notNull(),
    isCompanion: boolean('is_companion').notNull().default(false),
  },
  (t) => [
    check('order_items_quantity_check', sql`${t.quantity} > 0`),
    index('order_items_order_idx').on(t.orderId),
  ],
);

export const discountDocuments = pgTable(
  'discount_documents',
  {
    id: serial('id').primaryKey(),
    orderItemId: integer('order_item_id')
      .notNull()
      .references(() => orderItems.id, { onDelete: 'cascade' }),
    documentTypeId: integer('document_type_id')
      .notNull()
      .references(() => documentTypes.id),
    fileKey: text('file_key').notNull().unique(),
    status: documentStatus('status').notNull().default('attached'),
    confirmedBy: integer('confirmed_by').references(() => users.id),
    confirmedAt: timestamptz('confirmed_at'),
  },
  (t) => [index('discount_documents_item_idx').on(t.orderItemId)],
);

export const tickets = pgTable(
  'tickets',
  {
    id: uuid('id').primaryKey(),
    orderId: uuid('order_id')
      .notNull()
      .unique()
      .references(() => orders.id),
    code: char('code', { length: 6 }).notNull(),
    qrToken: text('qr_token').notNull(),
    status: ticketStatus('status').notNull().default('active'),
    redeemedAt: timestamptz('redeemed_at'),
    redeemedBy: integer('redeemed_by').references(() => users.id),
  },
  (t) => [
    uniqueIndex('tickets_active_code_idx')
      .on(t.code)
      .where(sql`${t.status} = 'active'`),
  ],
);

export const ticketScans = pgTable('ticket_scans', {
  id: serial('id').primaryKey(),
  ticketId: uuid('ticket_id').references(() => tickets.id),
  cashierId: integer('cashier_id')
    .notNull()
    .references(() => users.id),
  method: scanMethod('method').notNull(),
  result: scanResult('result').notNull(),
  createdAt: timestamptz('created_at').notNull().defaultNow(),
});

export const locations = pgTable('locations', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  sort: integer('sort').notNull(),
  titleRu: text('title_ru').notNull(),
  titleKk: text('title_kk').notNull(),
  shortRu: text('short_ru').notNull(),
  shortKk: text('short_kk').notNull(),
  descRu: text('desc_ru').notNull(),
  descKk: text('desc_kk').notNull(),
  imageKey: text('image_key').notNull(),
});

export const exhibits = pgTable('exhibits', {
  id: serial('id').primaryKey(),
  locationId: integer('location_id')
    .notNull()
    .references(() => locations.id, { onDelete: 'cascade' }),
  sort: integer('sort').notNull(),
  titleRu: text('title_ru').notNull(),
  titleKk: text('title_kk').notNull(),
  textRu: text('text_ru').notNull(),
  textKk: text('text_kk').notNull(),
});

export const faqItems = pgTable('faq_items', {
  id: serial('id').primaryKey(),
  sort: integer('sort').notNull(),
  qRu: text('q_ru').notNull(),
  qKk: text('q_kk').notNull(),
  aRu: text('a_ru').notNull(),
  aKk: text('a_kk').notNull(),
});

export const rules = pgTable('rules', {
  id: serial('id').primaryKey(),
  sort: integer('sort').notNull(),
  bodyRu: text('body_ru').notNull(),
  bodyKk: text('body_kk').notNull(),
});

export const settings = pgTable('settings', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
});

export const errorReports = pgTable('error_reports', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
  title: text('title').notNull(),
  body: text('body').notNull(),
  meta: jsonb('meta').notNull().$type<Record<string, string>>(),
  createdAt: timestamptz('created_at').notNull().defaultNow(),
});
