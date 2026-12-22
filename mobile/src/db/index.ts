import { openDatabaseAsync, type SQLiteDatabase } from 'expo-sqlite';
import { TARIFF_CODES, type FaqItem, type HouseLocation, type Localized, type SyncContent, type Tariff, type TariffCode, type TicketDto, type DocumentCode } from '@shared/types';
import { SEED_CONTENT } from '@/content/seed';

/**
 * Локальная база: всё, что должно открываться без интернета.
 * Версии схемы переключаются через PRAGMA user_version.
 */
const MIGRATIONS: readonly string[] = [
  `
  CREATE TABLE kv (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL);
  CREATE TABLE cart (tariff_code TEXT PRIMARY KEY NOT NULL, qty INTEGER NOT NULL);
  CREATE TABLE cart_documents (
    idx INTEGER PRIMARY KEY NOT NULL, type TEXT NOT NULL, local_uri TEXT, uploaded_key TEXT
  );
  CREATE TABLE tickets_cache (
    id TEXT PRIMARY KEY NOT NULL, order_number INTEGER NOT NULL, code TEXT NOT NULL, qr_token TEXT NOT NULL,
    status TEXT NOT NULL, visit_date TEXT NOT NULL, items_json TEXT NOT NULL, total_kzt INTEGER NOT NULL,
    payment_title TEXT NOT NULL, redeemed_at TEXT, house_min INTEGER, tunnel_min INTEGER,
    thanks_shown INTEGER NOT NULL DEFAULT 0, synced_at TEXT NOT NULL
  );
  CREATE TABLE outbox (
    id INTEGER PRIMARY KEY AUTOINCREMENT, type TEXT NOT NULL, payload TEXT NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0, next_try_at INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE tariffs (code TEXT PRIMARY KEY NOT NULL, sort INTEGER NOT NULL, data TEXT NOT NULL);
  CREATE TABLE locations (code TEXT PRIMARY KEY NOT NULL, sort INTEGER NOT NULL, data TEXT NOT NULL);
  CREATE TABLE exhibits (
    location_code TEXT NOT NULL REFERENCES locations(code) ON DELETE CASCADE,
    sort INTEGER NOT NULL, data TEXT NOT NULL, PRIMARY KEY (location_code, sort)
  );
  CREATE TABLE faq (sort INTEGER PRIMARY KEY NOT NULL, data TEXT NOT NULL);
  CREATE TABLE rules (sort INTEGER PRIMARY KEY NOT NULL, data TEXT NOT NULL);
  `,
  // Билеты прежних версий оформлялись как оплаченные.
  `ALTER TABLE tickets_cache ADD COLUMN paid INTEGER NOT NULL DEFAULT 1;`,
];

let opened: Promise<SQLiteDatabase> | null = null;

async function open(): Promise<SQLiteDatabase> {
  const db = await openDatabaseAsync('perevernutyi-dom.db');
  await db.execAsync('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  const version = row?.user_version ?? 0;
  for (let v = version; v < MIGRATIONS.length; v++) {
    await db.withTransactionAsync(async () => {
      await db.execAsync(MIGRATIONS[v] ?? '');
      if (v === 0) await writeContent(db, SEED_CONTENT);
      await db.execAsync(`PRAGMA user_version = ${v + 1}`);
    });
  }
  return db;
}

export function getDb(): Promise<SQLiteDatabase> {
  opened ??= open().catch((error: unknown) => {
    opened = null;
    throw error;
  });
  return opened;
}

/** Соединение одно, поэтому записи идут строго по очереди и не попадают в чужую транзакцию. */
let queue: Promise<unknown> = Promise.resolve();

function write<T>(job: (db: SQLiteDatabase) => Promise<T>): Promise<T> {
  const next = queue.then(async () => job(await getDb()));
  queue = next.catch(() => undefined);
  return next;
}

function transaction(job: (db: SQLiteDatabase) => Promise<void>): Promise<void> {
  return write((db) => db.withTransactionAsync(() => job(db)));
}

// ---------- kv ----------

export type KvKey = 'lang' | 'theme' | 'user' | 'last_room' | 'content_version' | 'settings' | 'last_sync' | 'push_token' | 'notices_off';

export async function kvGet(key: KvKey): Promise<string | null> {
  const db = await getDb();
  const row = await db.getFirstAsync<{ value: string }>('SELECT value FROM kv WHERE key = ?', key);
  return row?.value ?? null;
}

export function kvSet(key: KvKey, value: string | null): Promise<void> {
  return write(async (db) => {
    if (value === null) await db.runAsync('DELETE FROM kv WHERE key = ?', key);
    else await db.runAsync('INSERT OR REPLACE INTO kv (key, value) VALUES (?, ?)', key, value);
  });
}

// ---------- Справочники ----------

async function writeContent(db: SQLiteDatabase, content: SyncContent): Promise<void> {
  await db.execAsync('DELETE FROM tariffs; DELETE FROM exhibits; DELETE FROM locations; DELETE FROM faq; DELETE FROM rules;');
  for (const t of content.tariffs) {
    await db.runAsync('INSERT INTO tariffs (code, sort, data) VALUES (?, ?, ?)', t.code, t.sort, JSON.stringify(t));
  }
  for (const { exhibits, ...location } of content.locations) {
    const data = JSON.stringify(location);
    await db.runAsync('INSERT INTO locations (code, sort, data) VALUES (?, ?, ?)', location.code, location.sort, data);
    for (const [i, exhibit] of exhibits.entries()) {
      const args = [location.code, i, JSON.stringify(exhibit)];
      await db.runAsync('INSERT INTO exhibits (location_code, sort, data) VALUES (?, ?, ?)', args);
    }
  }
  for (const [i, item] of content.faq.entries()) {
    await db.runAsync('INSERT INTO faq (sort, data) VALUES (?, ?)', i, JSON.stringify(item));
  }
  for (const [i, rule] of content.rules.entries()) {
    await db.runAsync('INSERT INTO rules (sort, data) VALUES (?, ?)', i, JSON.stringify(rule));
  }
  await db.runAsync("INSERT OR REPLACE INTO kv (key, value) VALUES ('settings', ?)", JSON.stringify(content.settings));
}

export function saveContent(content: SyncContent, version: string): Promise<void> {
  return transaction(async (db) => {
    await writeContent(db, content);
    await db.runAsync("INSERT OR REPLACE INTO kv (key, value) VALUES ('content_version', ?)", version);
  });
}

export async function loadContent(): Promise<SyncContent> {
  const db = await getDb();
  const rows = async <T,>(sql: string): Promise<T[]> =>
    (await db.getAllAsync<{ data: string }>(sql)).map((r) => JSON.parse(r.data) as T);

  const tariffs = await rows<Tariff>('SELECT data FROM tariffs ORDER BY sort');
  const locations = await rows<Omit<HouseLocation, 'exhibits'>>('SELECT data FROM locations ORDER BY sort');
  const exhibits = await db.getAllAsync<{ location_code: string; data: string }>(
    'SELECT location_code, data FROM exhibits ORDER BY location_code, sort',
  );
  const settings = await kvGet('settings');
  return {
    tariffs,
    locations: locations.map((l) => ({
      ...l,
      exhibits: exhibits
        .filter((e) => e.location_code === l.code)
        .map((e) => JSON.parse(e.data) as HouseLocation['exhibits'][number]),
    })),
    faq: await rows<FaqItem>('SELECT data FROM faq ORDER BY sort'),
    rules: await rows<Localized>('SELECT data FROM rules ORDER BY sort'),
    settings: settings === null ? SEED_CONTENT.settings : { ...SEED_CONTENT.settings, ...(JSON.parse(settings) as Partial<SyncContent['settings']>) },
  };
}

// ---------- Корзина ----------

export interface CartDocument {
  type: DocumentCode;
  localUri: string | null;
  uploadedKey: string | null;
}

export function saveCart(quantities: Partial<Record<TariffCode, number>>, documents: CartDocument[]): Promise<void> {
  return transaction(async (db) => {
    await db.execAsync('DELETE FROM cart; DELETE FROM cart_documents;');
    for (const [code, qty] of Object.entries(quantities)) {
      await db.runAsync('INSERT INTO cart (tariff_code, qty) VALUES (?, ?)', code, qty);
    }
    for (const [i, d] of documents.entries()) {
      const args = [i, d.type, d.localUri, d.uploadedKey];
      await db.runAsync('INSERT INTO cart_documents (idx, type, local_uri, uploaded_key) VALUES (?, ?, ?, ?)', args);
    }
  });
}

export async function loadCart(): Promise<{
  quantities: Partial<Record<TariffCode, number>>;
  documents: CartDocument[];
}> {
  const db = await getDb();
  const quantities: Partial<Record<TariffCode, number>> = {};
  for (const row of await db.getAllAsync<{ tariff_code: string; qty: number }>('SELECT * FROM cart')) {
    const code = TARIFF_CODES.find((c) => c === row.tariff_code);
    if (code !== undefined) quantities[code] = row.qty;
  }
  const documents = await db.getAllAsync<{ type: DocumentCode; local_uri: string | null; uploaded_key: string | null }>(
    'SELECT * FROM cart_documents ORDER BY idx',
  );
  return {
    quantities,
    documents: documents.map((d) => ({ type: d.type, localUri: d.local_uri, uploadedKey: d.uploaded_key })),
  };
}

// ---------- Билеты ----------

export interface CachedTicket extends TicketDto {
  thanksShown: boolean;
}

interface TicketRow {
  id: string;
  order_number: number;
  code: string;
  qr_token: string;
  status: TicketDto['status'];
  visit_date: string;
  items_json: string;
  total_kzt: number;
  payment_title: string;
  paid: number;
  redeemed_at: string | null;
  house_min: number | null;
  tunnel_min: number | null;
  thanks_shown: number;
}

async function upsertTicket(db: SQLiteDatabase, t: TicketDto): Promise<void> {
  await db.runAsync(
    `INSERT INTO tickets_cache (id, order_number, code, qr_token, status, visit_date, items_json, total_kzt,
       payment_title, redeemed_at, house_min, tunnel_min, synced_at, paid)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET code = excluded.code, qr_token = excluded.qr_token, status = excluded.status,
       visit_date = excluded.visit_date, items_json = excluded.items_json, total_kzt = excluded.total_kzt,
       payment_title = excluded.payment_title, redeemed_at = excluded.redeemed_at, house_min = excluded.house_min,
       tunnel_min = excluded.tunnel_min, synced_at = excluded.synced_at, paid = excluded.paid`,
    [
      t.id,
      t.orderNumber,
      t.code,
      t.qrToken,
      t.status,
      t.visitDate,
      JSON.stringify(t.items),
      t.totalKzt,
      t.paymentTitle,
      t.redeemedAt,
      t.houseMin,
      t.tunnelMin,
      new Date().toISOString(),
      t.paid ? 1 : 0,
    ],
  );
}

export function saveTicket(ticket: TicketDto): Promise<void> {
  return write((db) => upsertTicket(db, ticket));
}

export function replaceTickets(tickets: TicketDto[]): Promise<void> {
  return transaction(async (db) => {
    const marks = tickets.map(() => '?').join(', ');
    await db.runAsync(
      `DELETE FROM tickets_cache WHERE id NOT IN (${marks})`,
      tickets.map((t) => t.id),
    );
    for (const ticket of tickets) await upsertTicket(db, ticket);
  });
}

export async function loadTickets(): Promise<CachedTicket[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<TicketRow>('SELECT * FROM tickets_cache ORDER BY order_number DESC');
  return rows.map((r) => ({
    id: r.id,
    orderNumber: r.order_number,
    code: r.code,
    qrToken: r.qr_token,
    status: r.status,
    visitDate: r.visit_date,
    totalKzt: r.total_kzt,
    paymentTitle: r.payment_title,
    paid: r.paid === 1,
    redeemedAt: r.redeemed_at,
    houseMin: r.house_min,
    tunnelMin: r.tunnel_min,
    items: JSON.parse(r.items_json) as TicketDto['items'],
    thanksShown: r.thanks_shown === 1,
  }));
}

export function markThanksShown(id: string): Promise<void> {
  return write(async (db) => {
    await db.runAsync('UPDATE tickets_cache SET thanks_shown = 1 WHERE id = ?', id);
  });
}

export function clearTickets(): Promise<void> {
  return write((db) => db.execAsync('DELETE FROM tickets_cache'));
}

// ---------- Очередь отправки ----------

export interface OutboxRow {
  id: number;
  type: string;
  payload: string;
  attempts: number;
}

export function outboxAdd(type: 'report', payload: object): Promise<void> {
  return write(async (db) => {
    await db.runAsync('INSERT INTO outbox (type, payload) VALUES (?, ?)', type, JSON.stringify(payload));
  });
}

export async function outboxDue(now: number): Promise<OutboxRow[]> {
  const db = await getDb();
  return db.getAllAsync<OutboxRow>('SELECT id, type, payload, attempts FROM outbox WHERE next_try_at <= ? ORDER BY id', now);
}

export function outboxRemove(id: number): Promise<void> {
  return write(async (db) => {
    await db.runAsync('DELETE FROM outbox WHERE id = ?', id);
  });
}

export function outboxPostpone(id: number, nextTryAt: number): Promise<void> {
  return write(async (db) => {
    await db.runAsync('UPDATE outbox SET attempts = attempts + 1, next_try_at = ? WHERE id = ?', nextTryAt, id);
  });
}
