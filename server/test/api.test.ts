import { access, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import FormData from 'form-data';
import type { FastifyInstance } from 'fastify';
import bcrypt from 'bcryptjs';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startOutside, type Outside } from './outside';
import { buildApp } from '../src/app';
import type { AppConfig } from '../src/config';
import { openDatabase, type DbHandle } from '../src/db/client';
import { TEST_ACCOUNTS, seedIfEmpty } from '../src/db/seed';
import { discountDocuments, errorReports, passwordResets, roles, ticketScans, users } from '../src/db/schema';
import { BackupService } from '../src/services/backup';
import { purgeExpired } from '../src/services/privacy';
import { UploadStore } from '../src/services/uploads';
import { addDays, aqtauDate } from '../../shared/dates';
import type { AuthResponse, LookupResponse, TariffCode, TicketDto } from '../../shared/types';

let handle: DbHandle;
let app: FastifyInstance;
let uploadsDir: string;
let visitor: AuthResponse;
let cashier: AuthResponse;
let admin: AuthResponse;
let outside: Outside;
let clock: number | null = null;

const today = aqtauDate();
/** Полдень: запись на сегодня открыта, в какой бы час ни запускались тесты. */
const noon = Date.parse(`${today}T12:00:00+05:00`);
type Items = Partial<Record<TariffCode, number>>;

async function call(method: 'GET' | 'POST' | 'PATCH' | 'DELETE', url: string, token?: string, payload?: object) {
  return app.inject({
    method,
    url: `/api/v1${url}`,
    headers: token === undefined ? {} : { authorization: `Bearer ${token}` },
    ...(payload === undefined ? {} : { payload }),
  });
}

const login = async (phone: string, password: string) => call('POST', '/auth/login', undefined, { phone, password });
const toItems = (items: Items) => Object.entries(items).map(([code, qty]) => ({ code, qty }));

async function order(items: Items, extra: object = {}) {
  return call('POST', '/orders', visitor.accessToken, {
    items: toItems(items),
    documents: [],
    visitDate: today,
    paymentMethod: 'KASPI_QR',
    rulesAccepted: true,
    ...extra,
  });
}
const quote = async (items: Items) => (await call('POST', '/orders/quote', undefined, { items: toItems(items) })).json();
const lookup = async (payload: object) =>
  (await call('POST', '/admin/tickets/lookup', cashier.accessToken, payload)).json<LookupResponse>();
const pay = async (id: string) => call('POST', `/admin/tickets/${id}/pay`, cashier.accessToken, {});
const redeemOnly = async (id: string) => call('POST', `/admin/tickets/${id}/redeem`, cashier.accessToken, {});
const redeem = async (id: string) => {
  await pay(id);
  return redeemOnly(id);
};

async function upload(token: string, data: Buffer, url = '/uploads/document') {
  const form = new FormData();
  form.append('file', data, { filename: 'doc.jpg', contentType: 'image/jpeg' });
  return app.inject({
    method: 'POST',
    url: `/api/v1${url}`,
    headers: { ...form.getHeaders(), authorization: `Bearer ${token}` },
    payload: form.getBuffer(),
  });
}
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);

beforeAll(async () => {
  outside = await startOutside();
  handle = await openDatabase({ memory: true });
  await seedIfEmpty(handle.db, { testAccounts: true });
  uploadsDir = await mkdtemp(join(tmpdir(), 'pd-uploads-'));
  const config: AppConfig = {
    port: 0,
    databaseUrl: null,
    dataDir: uploadsDir,
    uploadsDir,
    jwtSecret: 'test-access',
    jwtRefreshSecret: 'test-refresh',
    qrSecret: 'test-qr',
    paymentMode: 'desk',
    backupDir: uploadsDir,
    trustProxy: false,
    legal: {
      operator: 'ИП «Тест»',
      bin: '000000000000',
      address: 'г. Актау',
      email: 'privacy@example.kz',
      effectiveDate: '1 января 2027 г.',
    },
  };
  app = await buildApp({ db: handle.db, config, now: () => clock ?? noon, telegramUrl: outside.url, pushUrl: `${outside.url}/push` });
  visitor = (await login(TEST_ACCOUNTS[0].phone, TEST_ACCOUNTS[0].password)).json();
  cashier = (await login(TEST_ACCOUNTS[1].phone, TEST_ACCOUNTS[1].password)).json();
  const [role] = await handle.db.select().from(roles).where(eq(roles.code, 'admin'));
  await handle.db.insert(users).values({
    name: 'Директор',
    phone: '+77000000003',
    passwordHash: await bcrypt.hash('director1', 4),
    roleId: role?.id ?? 0,
    pdConsentAt: new Date(),
  });
  admin = (await login('+77000000003', 'director1')).json();
});

afterAll(async () => {
  await app.close();
  await handle.close();
  outside.close();
  await rm(uploadsDir, { recursive: true, force: true });
});

describe('расчёт корзины', () => {
  it('даёт спеццену на Тоннель гостям дома', async () => {
    expect((await quote({ HOUSE_ADULT: 1, TUNNEL_STD: 1 })).total).toBe(3500 + 1000);
    expect((await quote({ TUNNEL_STD: 1 })).total).toBe(1400);
    expect((await quote({ TUNNEL_GUEST: 1 })).total).toBe(1400);
    const mixed = await quote({ HOUSE_ADULT: 2, TUNNEL_STD: 3 });
    expect(mixed.quantities).toMatchObject({ TUNNEL_GUEST: 2, TUNNEL_STD: 1 });
    expect(mixed.total).toBe(2 * 3500 + 2 * 1000 + 1400);
  });

  it('считает корзину с макета: 10 500 ₸', async () => {
    const cart = await quote({ HOUSE_ADULT: 1, HOUSE_CHILD: 1, TUNNEL_GUEST: 1, PHOTO_FRAME_10x15: 1 });
    expect(cart.total).toBe(10_500);
  });
});

describe('оформление', () => {
  it('не пропускает без согласия с правилами', async () => {
    const res = await order({ HOUSE_ADULT: 1 }, { rulesAccepted: false });
    expect(res.statusCode).toBe(422);
    expect(res.json().error.code).toBe('RULES_NOT_ACCEPTED');
  });

  it('группа: 9 нельзя, 10 — с бесплатным сопровождающим', async () => {
    const nine = await order({ HOUSE_GROUP: 9 });
    expect(nine.statusCode).toBe(422);
    expect(nine.json().error.code).toBe('GROUP_MIN_10');

    const ten = await order({ HOUSE_GROUP: 10 });
    expect(ten.statusCode).toBe(201);
    const ticket = ten.json<TicketDto>();
    expect(ticket.totalKzt).toBe(20_000);
    const companion = ticket.items.find((i) => i.isCompanion);
    expect(companion).toMatchObject({ qty: 1, unitPrice: 0, title: { ru: 'Сопровождающий (18+)' } });
  });

  it('проверяет дату: от сегодня до +13 дней', async () => {
    expect((await order({ HOUSE_ADULT: 1 }, { visitDate: addDays(today, -1) })).statusCode).toBe(422);
    expect((await order({ HOUSE_ADULT: 1 }, { visitDate: addDays(today, 14) })).statusCode).toBe(422);
    expect((await order({ HOUSE_ADULT: 1 }, { visitDate: addDays(today, 13) })).statusCode).toBe(201);
  });

  it('пустую корзину и неизвестный тариф не принимает', async () => {
    expect((await order({})).json().error.code).toBe('CART_EMPTY');
    const res = await order({}, { items: [{ code: 'NOPE', qty: 1 }] });
    expect(res.statusCode).toBe(422);
  });

  it('начинает нумерацию с 2048 и не показывает чужие билеты', async () => {
    const mine = (await call('GET', '/me/tickets', visitor.accessToken)).json<TicketDto[]>();
    expect(Math.min(...mine.map((t) => t.orderNumber))).toBeGreaterThanOrEqual(2048);
    const other = (
      await call('POST', '/auth/register', undefined, { name: 'Другой', phone: '+77010000003', password: 'password1' })
    ).json<AuthResponse>();
    expect((await call('GET', `/me/tickets/${mine[0]?.id}`, other.accessToken)).statusCode).toBe(404);
    expect((await call('GET', '/me/tickets', other.accessToken)).json()).toEqual([]);
  });
});

describe('льготный билет', () => {
  it('требует фото и подтверждения кассиром', async () => {
    const missing = await order({ HOUSE_BENEFIT: 1 });
    expect(missing.statusCode).toBe(422);
    expect(missing.json().error.code).toBe('DOCUMENT_REQUIRED');

    expect((await upload(visitor.accessToken, Buffer.from('not an image'))).statusCode).toBe(415);
    const { key } = (await upload(visitor.accessToken, JPEG)).json<{ key: string }>();
    const foreign = (await upload(cashier.accessToken, JPEG)).json<{ key: string }>();
    const stolen = await order({ HOUSE_BENEFIT: 1 }, { documents: [{ type: 'PENSION', key: foreign.key }] });
    expect(stolen.statusCode).toBe(422);

    const created = await order({ HOUSE_BENEFIT: 1 }, { documents: [{ type: 'PENSION', key }] });
    expect(created.statusCode).toBe(201);
    const reused = await order({ HOUSE_BENEFIT: 1 }, { documents: [{ type: 'PENSION', key }] });
    expect(reused.statusCode).toBe(422);

    const ticket = created.json<TicketDto>();
    const found = await lookup({ code: ticket.code });
    expect(found.result).toBe('valid');
    const doc = found.ticket?.documents[0];
    expect(doc).toMatchObject({ type: 'PENSION', status: 'attached' });

    expect((await redeem(ticket.id)).json().error.code).toBe('DOCUMENT_NOT_CONFIRMED');
    const file = await call('GET', `/admin/documents/${doc?.id}/file`, cashier.accessToken);
    expect(file.rawPayload.equals(JPEG)).toBe(true);
    expect((await call('GET', `/admin/documents/${doc?.id}/file`, visitor.accessToken)).statusCode).toBe(403);

    expect((await call('POST', `/admin/documents/${doc?.id}/confirm`, cashier.accessToken)).statusCode).toBe(204);
    expect((await redeem(ticket.id)).statusCode).toBe(200);
  });
});

describe('погашение', () => {
  it('первый проход открывает вход, второй блокируется', async () => {
    const ticket = (await order({ HOUSE_ADULT: 1, TUNNEL_STD: 1 })).json<TicketDto>();
    expect(ticket).toMatchObject({ houseMin: 60, tunnelMin: 4, status: 'active' });
    const found = await lookup({ qrToken: ticket.qrToken });
    expect(found).toMatchObject({ result: 'valid', ticket: { phoneMasked: '+7 700 •••-00-01' } });

    expect((await redeem(ticket.id)).statusCode).toBe(200);
    const second = await redeem(ticket.id);
    expect(second.statusCode).toBe(409);
    expect(second.json().error).toMatchObject({ code: 'ALREADY_USED' });
    expect(second.json().error.details.redeemedAt).toBeTruthy();
    expect((await lookup({ qrToken: ticket.qrToken })).result).toBe('already_used');

    const mine = (await call('GET', `/me/tickets/${ticket.id}`, visitor.accessToken)).json<TicketDto>();
    expect(mine.status).toBe('used');
    expect(mine.redeemedAt).not.toBeNull();
    const scans = await handle.db.select().from(ticketScans).where(eq(ticketScans.ticketId, ticket.id));
    expect(scans.map((s) => s.result)).toEqual(['valid', 'redeemed', 'already_used', 'already_used']);
  });

  it('из двух одновременных погашений проходит ровно одно', async () => {
    const ticket = (await order({ HOUSE_ADULT: 1 })).json<TicketDto>();
    const results = await Promise.all([redeem(ticket.id), redeem(ticket.id)]);
    expect(results.map((r) => r.statusCode).sort()).toEqual([200, 409]);
  });

  it('отклоняет подделанный QR и чужую дату', async () => {
    const ticket = (await order({ HOUSE_ADULT: 1 }, { visitDate: addDays(today, 1) })).json<TicketDto>();
    const [prefix, payload, signature] = ticket.qrToken.split('.');
    const forgedPayload = Buffer.from(
      Buffer.from(payload ?? '', 'base64url').toString().replace(addDays(today, 1), today),
    ).toString('base64url');
    expect((await lookup({ qrToken: `${prefix}.${forgedPayload}.${signature}` })).result).toBe('invalid');
    expect((await lookup({ qrToken: 'https://example.com' })).result).toBe('invalid');
    expect((await lookup({ qrToken: ticket.qrToken })).result).toBe('wrong_date');
    expect((await redeem(ticket.id)).json().error.code).toBe('WRONG_DATE');
  });

  it('непогашенный билет истекает на следующий день', async () => {
    const ticket = (await order({ HOUSE_ADULT: 1 })).json<TicketDto>();
    clock = Date.now() + 24 * 60 * 60 * 1000;
    try {
      const mine = (await call('GET', `/me/tickets/${ticket.id}`, visitor.accessToken)).json<TicketDto>();
      expect(mine.status).toBe('expired');
      expect((await lookup({ qrToken: ticket.qrToken })).result).toBe('wrong_date');
    } finally {
      clock = null;
    }
  });
});

describe('доступ и аккаунты', () => {
  it('хранит пароль как bcrypt-хеш', async () => {
    const [row] = await handle.db.select().from(users).where(eq(users.phone, TEST_ACCOUNTS[0].phone));
    expect(row?.passwordHash).toMatch(/^\$2[aby]\$12\$/);
  });

  it('не пускает посетителя и гостя в кассу', async () => {
    const payload = { code: '123456' };
    expect((await call('POST', '/admin/tickets/lookup', visitor.accessToken, payload)).statusCode).toBe(403);
    expect((await call('POST', '/admin/tickets/lookup', undefined, payload)).statusCode).toBe(401);
  });

  it('блокирует вход после пяти ошибок', async () => {
    const phone = '+77010000009';
    await call('POST', '/auth/register', undefined, { name: 'Тест', phone, password: 'password1' });
    for (const target of [phone, '+77019999999']) {
      for (let i = 0; i < 5; i++) expect((await login(target, 'wrong-pass')).statusCode).toBe(401);
      expect((await login(target, 'password1')).statusCode).toBe(429);
    }
  });

  it('не регистрирует один номер дважды', async () => {
    const body = { name: 'Тест', phone: TEST_ACCOUNTS[0].phone, password: 'password1' };
    expect((await call('POST', '/auth/register', undefined, body)).json().error.code).toBe('PHONE_TAKEN');
  });

  it('обновляет сессию и отзывает её при выходе', async () => {
    const next = (await call('POST', '/auth/refresh', undefined, { refreshToken: visitor.refreshToken })).json<AuthResponse>();
    expect(next.refreshToken).not.toBe(visitor.refreshToken);
    const { refreshToken, accessToken } = next;
    expect((await call('POST', '/auth/logout', accessToken, { refreshToken })).statusCode).toBe(204);
    expect((await call('POST', '/auth/refresh', undefined, { refreshToken })).statusCode).toBe(401);
  });

  it('отдаёт контент и принимает сообщение об ошибке от гостя', async () => {
    const sync = (await call('GET', '/sync')).json();
    expect(sync.content.locations).toHaveLength(7);
    expect(sync.content.tariffs).toHaveLength(11);
    expect((await call('GET', `/sync?since=${sync.version}`)).json()).toEqual({ changed: false, version: sync.version });
    const report = { title: 'Не открывается', body: 'Описание проблемы', meta: { platform: 'ios' } };
    expect((await call('POST', '/reports', undefined, report)).statusCode).toBe(201);
  });
});

const exists = (key: string) =>
  access(join(uploadsDir, key)).then(
    () => true,
    () => false,
  );

describe('персональные данные', () => {
  it('удаляет аккаунт: стирает данные, фото и сессии, аннулирует билеты', async () => {
    const phone = '+77010000100';
    const me = (await call('POST', '/auth/register', undefined, { name: 'Айгерим', phone, password: 'password1' })).json<AuthResponse>();
    const { key } = (await upload(me.accessToken, JPEG)).json<{ key: string }>();
    const created = await call('POST', '/orders', me.accessToken, {
      items: toItems({ HOUSE_BENEFIT: 1 }),
      documents: [{ type: 'BIRTHDAY', key }],
      visitDate: today,
      paymentMethod: 'KASPI_QR',
      rulesAccepted: true,
    });
    const ticket = created.json<TicketDto>();
    expect(await exists(key)).toBe(true);

    expect((await call('DELETE', '/me', me.accessToken, { password: 'wrong-pass' })).statusCode).toBe(403);
    expect((await call('DELETE', '/me', me.accessToken, { password: 'password1' })).statusCode).toBe(204);

    expect(await exists(key)).toBe(false);
    expect((await login(phone, 'password1')).statusCode).toBe(401);
    expect((await call('POST', '/auth/refresh', undefined, { refreshToken: me.refreshToken })).statusCode).toBe(401);
    const [row] = await handle.db.select().from(users).where(eq(users.id, me.user.id));
    expect(row?.name).toBe('Удалённый аккаунт');
    expect(row?.phone).not.toContain('7010000100');
    expect((await lookup({ code: ticket.code })).result).not.toBe('valid');
    // Номер снова свободен для новой регистрации.
    const again = await call('POST', '/auth/register', undefined, { name: 'Айгерим', phone, password: 'password2' });
    expect(again.statusCode).toBe(201);
  });

  it('удаляет аккаунт с веб-страницы по номеру и паролю', async () => {
    const phone = '+77010000101';
    await call('POST', '/auth/register', undefined, { name: 'Ерлан', phone, password: 'password1' });
    const web = (password: string) =>
      app.inject({ method: 'POST', url: '/api/v1/account/delete', payload: { phone, password } });
    expect((await web('wrong-pass')).statusCode).toBe(401);
    expect((await web('password1')).statusCode).toBe(204);
    expect((await login(phone, 'password1')).statusCode).toBe(401);
  });

  it('через 30 дней после визита удаляет фото документов, через год — сообщения', async () => {
    const { key } = (await upload(visitor.accessToken, JPEG)).json<{ key: string }>();
    expect((await order({ HOUSE_BENEFIT: 1 }, { documents: [{ type: 'PENSION', key }] })).statusCode).toBe(201);
    const store = new UploadStore(uploadsDir);
    const day = 24 * 60 * 60 * 1000;

    await purgeExpired(handle.db, store, Date.now() + 30 * day);
    expect(await exists(key)).toBe(true);
    await purgeExpired(handle.db, store, Date.now() + 31 * day);
    expect(await exists(key)).toBe(false);
    const left = await handle.db.select().from(discountDocuments).where(eq(discountDocuments.fileKey, key));
    expect(left).toHaveLength(0);

    const before = (await handle.db.select().from(errorReports)).length;
    expect(before).toBeGreaterThan(0);
    await purgeExpired(handle.db, store, Date.now() + 366 * day);
    expect(await handle.db.select().from(errorReports)).toHaveLength(0);
  });

  it('отдаёт политику конфиденциальности и страницу удаления на двух языках', async () => {
    const ru = await app.inject({ method: 'GET', url: '/privacy' });
    expect(ru.statusCode).toBe(200);
    expect(ru.headers['content-type']).toContain('text/html');
    expect(ru.headers['content-security-policy']).toContain("default-src 'none'");
    expect(ru.body).toContain('Политика конфиденциальности');
    expect(ru.body).toContain('ИП «Тест»');
    expect(ru.body).toContain('/account/delete');
    const kk = await app.inject({ method: 'GET', url: '/privacy?lang=kk' });
    expect(kk.body).toContain('Құпиялылық саясаты');
    const del = await app.inject({ method: 'GET', url: '/account/delete?lang=kk' });
    expect(del.body).toContain('Аккаунтты жою');
    expect((await app.inject({ method: 'GET', url: '/privacy?lang=xx' })).statusCode).toBe(200);
  });
});

describe('профиль', () => {
  const phone = '+77010000200';
  let me: AuthResponse;
  beforeAll(async () => {
    me = (await call('POST', '/auth/register', undefined, { name: 'Дана', phone, password: 'password1' })).json();
  });

  it('меняет имя без пароля, а номер — только с паролем', async () => {
    const patch = (body: object) => call('PATCH', '/me', me.accessToken, body);
    expect((await patch({ name: 'Дана К.', phone })).json()).toMatchObject({ name: 'Дана К.', phone, avatar: null });
    expect((await patch({ name: 'Я', phone })).statusCode).toBe(422);

    const next = '+77010000201';
    expect((await patch({ name: 'Дана', phone: next })).json().error.code).toBe('WRONG_PASSWORD');
    expect((await patch({ name: 'Дана', phone: next, password: 'nope' })).json().error.code).toBe('WRONG_PASSWORD');
    const taken = await patch({ name: 'Дана', phone: TEST_ACCOUNTS[0].phone, password: 'password1' });
    expect(taken.json().error.code).toBe('PHONE_TAKEN');
    expect((await patch({ name: 'Дана', phone: next, password: 'password1' })).json().phone).toBe(next);
    expect((await login(next, 'password1')).statusCode).toBe(200);
    expect((await login(phone, 'password1')).statusCode).toBe(401);
  });

  it('хранит один аватар, старый файл удаляет', async () => {
    const send = async () => (await upload(me.accessToken, JPEG, '/me/avatar')).json<{ avatar: string }>().avatar;
    const first = await send();
    const file = await call('GET', `/avatars/${first}`);
    expect(file.statusCode).toBe(200);
    expect(file.rawPayload.equals(JPEG)).toBe(true);
    const second = await send();
    expect(await exists(first)).toBe(false);
    expect((await call('GET', '/me', me.accessToken)).json().avatar).toBe(second);
    expect((await call('DELETE', '/me/avatar', me.accessToken)).json().avatar).toBeNull();
    expect(await exists(second)).toBe(false);
    expect((await upload(me.accessToken, Buffer.from('text'), '/me/avatar')).statusCode).toBe(415);
  });

  it('не отдаёт фото документов через адрес аватаров и стирает аватар вместе с аккаунтом', async () => {
    const { key } = (await upload(me.accessToken, JPEG)).json<{ key: string }>();
    expect((await call('GET', `/avatars/${key}`)).statusCode).toBe(404);
    expect((await call('GET', '/avatars/..%2Fsecrets.json')).statusCode).toBe(404);
    const { avatar } = (await upload(me.accessToken, JPEG, '/me/avatar')).json<{ avatar: string }>();
    expect((await call('DELETE', '/me', me.accessToken, { password: 'password1' })).statusCode).toBe(204);
    expect(await exists(avatar)).toBe(false);
    expect(await exists(key)).toBe(false);
  });
});

describe('страница администратора', () => {
  const orders = async (query: string) =>
    (await call('GET', `/admin/orders?${query}`, admin.accessToken)).json<{
      items: { number: number; phoneMasked: string; status: string; items: { title: string; qty: number }[] }[];
      today: { orders: number; used: number; paidKzt: number };
    }>();

  it('показывает заказы и сообщения только администратору', async () => {
    for (const url of ['/admin/orders', '/admin/reports']) {
      expect((await call('GET', url)).statusCode).toBe(401);
      expect((await call('GET', url, visitor.accessToken)).statusCode).toBe(403);
      expect((await call('GET', url, cashier.accessToken)).statusCode).toBe(403);
      expect((await call('GET', url, admin.accessToken)).statusCode).toBe(200);
    }
    const html = await app.inject({ method: 'GET', url: '/admin' });
    expect(html.body).toContain('noindex');
    expect(html.headers['content-security-policy']).toContain("default-src 'none'");
  });

  it('ищет по номеру, коду, телефону и имени, считает сегодняшние заказы', async () => {
    const before = (await orders('')).today;
    const ticket = (await order({ HOUSE_ADULT: 2 })).json<TicketDto>();
    const after = await orders('');
    expect(after.today).toEqual({ ...before, orders: before.orders + 1 });
    await pay(ticket.id);
    expect((await orders('')).today.paidKzt).toBe(before.paidKzt + 7000);
    expect(after.items[0]).toMatchObject({ number: ticket.orderNumber, status: 'active', phoneMasked: '+7 700 •••-00-01' });
    expect(after.items[0]?.items[0]?.qty).toBe(2);
    expect(JSON.stringify(after)).not.toContain('77000000001');

    for (const q of [`#${ticket.orderNumber}-АКТ`, ticket.code, '8 700 000-00-01', 'посетит']) {
      const found = await orders(`q=${encodeURIComponent(q)}`);
      expect(found.items.some((o) => o.number === ticket.orderNumber)).toBe(true);
    }
    expect((await orders('q=%25')).items).toHaveLength(0);
    expect((await orders('status=used')).items.every((o) => o.status === 'used')).toBe(true);
  });

  it('показывает автора сообщения', async () => {
    const body = { title: 'Проверка связи', body: 'Кнопка не нажимается', meta: { platform: 'android' } };
    await call('POST', '/reports', visitor.accessToken, body);
    const { items } = (await call('GET', '/admin/reports', admin.accessToken)).json();
    expect(items[0]).toMatchObject({ ...body, name: 'Посетитель', phone: '+7 700 000-00-01' });
  });
});

const patch = (url: string, body: object) => call('PATCH', url, admin.accessToken, body);
const wait = async (check: () => boolean) => {
  for (let i = 0; i < 100 && !check(); i++) await new Promise((resolve) => setTimeout(resolve, 20));
  expect(check()).toBe(true);
};
const signUp = async (phone: string) =>
  (await call('POST', '/auth/register', undefined, { name: 'Гость', phone, password: 'password1' })).json<AuthResponse>();
const orderAs = async (user: AuthResponse, visitDate: string) =>
  call('POST', '/orders', user.accessToken, {
    items: toItems({ HOUSE_ADULT: 1 }),
    documents: [],
    visitDate,
    paymentMethod: 'KASPI_QR',
    rulesAccepted: true,
  });

describe('оплата на кассе', () => {
  it('без оплаты не пускает, после «Оплачено» пускает', async () => {
    const ticket = (await order({ HOUSE_ADULT: 1 })).json<TicketDto>();
    expect(ticket.paid).toBe(false);
    expect((await lookup({ code: ticket.code })).ticket).toMatchObject({ paid: false, totalKzt: 3500 });
    expect((await redeemOnly(ticket.id)).json().error.code).toBe('NOT_PAID');
    expect((await call('POST', `/admin/tickets/${ticket.id}/pay`, visitor.accessToken, {})).statusCode).toBe(403);
    expect((await pay(ticket.id)).statusCode).toBe(204);
    expect((await pay(ticket.id)).statusCode).toBe(204);
    expect((await lookup({ code: ticket.code })).ticket?.paid).toBe(true);
    expect((await redeemOnly(ticket.id)).statusCode).toBe(200);
  });
});

describe('запись по графику', () => {
  const weekday = '2027-01-13'; // среда, 15:00–22:00
  const at = (time: string) => (clock = Date.parse(`${weekday}T${time}:00+05:00`));

  it('закрывает сегодня за час до конца работы', async () => {
    try {
      at('20:59');
      expect((await order({ HOUSE_ADULT: 1 }, { visitDate: weekday })).statusCode).toBe(201);
      at('21:00');
      expect((await order({ HOUSE_ADULT: 1 }, { visitDate: weekday })).json().error.code).toBe('DATE_LATE');
      at('23:00');
      expect((await order({ HOUSE_ADULT: 1 }, { visitDate: weekday })).json().error.code).toBe('DATE_LATE');
      expect((await order({ HOUSE_ADULT: 1 }, { visitDate: addDays(weekday, 1) })).statusCode).toBe(201);
      await patch('/admin/settings', { last_entry_min: 120 });
      at('20:30');
      expect((await order({ HOUSE_ADULT: 1 }, { visitDate: weekday })).json().error.code).toBe('DATE_LATE');
    } finally {
      await patch('/admin/settings', { last_entry_min: 60 });
      clock = null;
    }
  });

  it('не записывает на закрытые дни', async () => {
    const day = addDays(today, 3);
    expect((await patch('/admin/settings', { closed_dates: [day] })).statusCode).toBe(204);
    expect((await call('GET', '/sync')).json().content.settings.closedDates).toEqual([day]);
    expect((await order({ HOUSE_ADULT: 1 }, { visitDate: day })).json().error.code).toBe('DATE_CLOSED');
    await patch('/admin/settings', { closed_dates: [] });
    expect((await patch('/admin/settings', { hours_weekdays: 'весь день' })).statusCode).toBe(422);
    expect((await patch('/admin/settings', { closed_dates: ['завтра'] })).statusCode).toBe(422);
  });
});

describe('перенос и отмена', () => {
  const change = (id: string, what: string, body: object = {}, who = visitor) =>
    call('POST', `/me/tickets/${id}/${what}`, who.accessToken, body);

  it('переносит билет: код прежний, новая дата действует', async () => {
    const ticket = (await order({ HOUSE_ADULT: 1 }, { visitDate: addDays(today, 5) })).json<TicketDto>();
    expect((await change(ticket.id, 'reschedule', { visitDate: today }, await signUp('+77010000300'))).statusCode).toBe(404);
    expect((await change(ticket.id, 'reschedule', { visitDate: addDays(today, 40) })).json().error.code).toBe('VISIT_DATE_INVALID');
    const moved = (await change(ticket.id, 'reschedule', { visitDate: today })).json<TicketDto>();
    expect(moved).toMatchObject({ code: ticket.code, visitDate: today, status: 'active' });
    expect((await lookup({ qrToken: moved.qrToken })).result).toBe('valid');
    // В день визита менять уже поздно.
    expect((await change(ticket.id, 'reschedule', { visitDate: addDays(today, 2) })).json().error.code).toBe('CHANGE_TOO_LATE');
    expect((await change(ticket.id, 'cancel')).json().error.code).toBe('CHANGE_TOO_LATE');
  });

  it('отменяет билет, и он больше не действует', async () => {
    const ticket = (await order({ HOUSE_ADULT: 1 }, { visitDate: addDays(today, 5) })).json<TicketDto>();
    expect((await change(ticket.id, 'cancel')).json<TicketDto>().status).toBe('cancelled');
    expect((await lookup({ code: ticket.code })).result).toBe('invalid');
    expect((await change(ticket.id, 'cancel')).statusCode).toBe(409);
  });
});

describe('роли и сотрудники', () => {
  const staff = async () => (await call('GET', '/admin/staff', admin.accessToken)).json<{ items: { id: number; phone: string; role: string }[] }>().items;

  it('кассир сканирует, но не управляет', async () => {
    for (const url of ['/admin/content', '/admin/stats?from=2027-01-01&to=2027-01-02', '/admin/staff', '/admin/telegram', '/admin/backups']) {
      expect((await call('GET', url, cashier.accessToken)).statusCode).toBe(403);
    }
    expect((await call('PATCH', '/admin/tariffs/1/price', cashier.accessToken, { price: 1 })).statusCode).toBe(403);
    expect((await call('POST', '/admin/tickets/lookup', admin.accessToken, { code: '000000' })).statusCode).toBe(200);
  });

  it('отключённый кассир теряет доступ сразу, пароль меняет администратор', async () => {
    const person = { name: 'Касса 2', phone: '+77010000400', password: 'kassa-222', role: 'cashier' };
    expect((await call('POST', '/admin/staff', admin.accessToken, person)).statusCode).toBe(204);
    expect((await call('POST', '/admin/staff', admin.accessToken, person)).json().error.code).toBe('PHONE_TAKEN');
    const session = (await login(person.phone, person.password)).json<AuthResponse>();
    expect(session.user.role).toBe('cashier');
    const id = (await staff()).find((u) => u.phone === '+7 701 000-04-00')?.id ?? 0;

    await patch(`/admin/staff/${id}`, { password: 'kassa-333' });
    expect((await login(person.phone, person.password)).statusCode).toBe(401);
    expect((await login(person.phone, 'kassa-333')).statusCode).toBe(200);

    await patch(`/admin/staff/${id}`, { disabled: true });
    expect((await call('POST', '/admin/tickets/lookup', session.accessToken, { code: '000000' })).statusCode).toBe(401);
    expect((await login(person.phone, 'kassa-333')).json().error.code).toBe('ACCOUNT_DISABLED');
    await patch(`/admin/staff/${id}`, { disabled: false });
    expect((await login(person.phone, 'kassa-333')).statusCode).toBe(200);
  });

  it('администратор не может отключить или понизить себя', async () => {
    for (const body of [{ disabled: true }, { role: 'cashier' }]) {
      expect((await patch(`/admin/staff/${admin.user.id}`, body)).json().error.code).toBe('STAFF_SELF');
    }
    expect((await patch(`/admin/staff/${visitor.user.id}`, { role: 'admin' })).statusCode).toBe(404);
  });
});

describe('цены и тексты', () => {
  interface Editable {
    tariffs: { id: number; titleRu: string }[];
    faq: { id: number; qRu: string }[];
  }
  const content = async () => (await call('GET', '/admin/content', admin.accessToken)).json<Editable>();
  const sync = async () => (await call('GET', '/sync')).json().content;

  it('меняет цену для новых заказов и не меняет старые', async () => {
    const old = (await order({ HOUSE_ADULT: 1 })).json<TicketDto>();
    const id = (await content()).tariffs[0]?.id ?? 0;
    expect((await patch(`/admin/tariffs/${id}/price`, { price: 4000 })).statusCode).toBe(204);
    expect((await sync()).tariffs[0].price).toBe(4000);
    // Телефон со старой ценой не оформит заказ молча по новой.
    expect((await order({ HOUSE_ADULT: 1 }, { expectedTotal: 3500 })).json().error.code).toBe('PRICE_CHANGED');
    expect((await order({ HOUSE_ADULT: 1 }, { expectedTotal: 4000 })).json<TicketDto>().totalKzt).toBe(4000);
    expect((await call('GET', `/me/tickets/${old.id}`, visitor.accessToken)).json<TicketDto>().totalKzt).toBe(3500);
    for (const price of [-1, 10.5]) expect((await patch(`/admin/tariffs/${id}/price`, { price })).statusCode).toBe(422);
    await patch(`/admin/tariffs/${id}/price`, { price: 3500 });
  });

  it('правит тексты и вопросы, лишние поля не принимает', async () => {
    const { faq, tariffs } = await content();
    const first = faq[0]?.id ?? 0;
    expect((await patch(`/admin/texts/faq/${first}`, { qRu: 'Новый вопрос?' })).statusCode).toBe(204);
    expect((await sync()).faq[0].q.ru).toBe('Новый вопрос?');
    expect((await patch(`/admin/texts/tariffs/${tariffs[0]?.id}`, { priceKzt: '1' })).statusCode).toBe(422);
    expect((await patch(`/admin/texts/users/1`, { name: 'x' })).statusCode).toBe(422);
    const added = { qRu: 'В', qKk: 'С', aRu: 'О', aKk: 'Ж' };
    expect((await call('POST', '/admin/faq', admin.accessToken, added)).statusCode).toBe(204);
    const extra = (await content()).faq.at(-1);
    expect(extra).toMatchObject({ qRu: 'В' });
    expect((await call('DELETE', `/admin/faq/${extra?.id}`, admin.accessToken)).statusCode).toBe(204);
    expect((await content()).faq).toHaveLength(faq.length);
  });
});

describe('статистика и Excel', () => {
  it('считает по дням и отдаёт книгу Excel', async () => {
    const day = addDays(today, 11);
    const guest = await signUp('+77010000500');
    await orderAs(guest, day);
    const second = (await orderAs(guest, day)).json<TicketDto>();
    await call('POST', `/me/tickets/${second.id}/cancel`, guest.accessToken, {});
    const { days } = (await call('GET', `/admin/stats?from=${day}&to=${day}`, admin.accessToken)).json();
    expect(days).toEqual([{ date: day, orders: 1, tickets: 1, used: 0, missed: 0, cancelled: 1, paidKzt: 0 }]);
    const file = await call('GET', `/admin/export?from=${today}&to=${day}`, admin.accessToken);
    expect(file.statusCode).toBe(200);
    expect(file.rawPayload.subarray(0, 2).toString()).toBe('PK');
    expect((await call('GET', `/admin/export?from=${day}&to=${today}`, admin.accessToken)).statusCode).toBe(422);
  });
});

describe('пароли', () => {
  const reset = (phone: string, code: string, password = 'brand-new-1') => call('POST', '/auth/reset', undefined, { phone, code, password });
  const issue = async (phone: string) =>
    (await call('POST', `/admin/visitors/${encodeURIComponent(phone)}/reset-code`, admin.accessToken)).json<{ code: string }>().code;

  it('меняет пароль в профиле и завершает остальные сеансы', async () => {
    const phone = '+77010000600';
    const old = await signUp(phone);
    const change = (current: string) => call('POST', '/me/password', old.accessToken, { current, password: 'password2' });
    expect((await change('wrong')).json().error.code).toBe('WRONG_PASSWORD');
    const next = (await change('password1')).json<AuthResponse>();
    expect((await call('POST', '/auth/refresh', undefined, { refreshToken: old.refreshToken })).statusCode).toBe(401);
    expect((await call('POST', '/auth/refresh', undefined, { refreshToken: next.refreshToken })).statusCode).toBe(200);
    expect((await login(phone, 'password2')).statusCode).toBe(200);
  });

  it('код администратора срабатывает один раз', async () => {
    const phone = '+77010000601';
    await signUp(phone);
    const found = (await call('GET', '/admin/visitors?q=8701000 06 01', admin.accessToken)).json();
    expect(found.items).toHaveLength(1);
    const code = await issue(phone);
    expect((await reset(phone, code)).statusCode).toBe(200);
    expect((await login(phone, 'brand-new-1')).statusCode).toBe(200);
    expect((await reset(phone, code)).json().error.code).toBe('RESET_CODE_INVALID');
    expect((await reset('+77019990000', code)).json().error.code).toBe('RESET_CODE_INVALID');
  });

  it('после пяти ошибок и по истечении срока код не принимается', async () => {
    const phone = '+77010000602';
    const me = await signUp(phone);
    const code = await issue(phone);
    const wrong = code === '111111' ? '222222' : '111111';
    for (let i = 0; i < 5; i++) expect((await reset(phone, wrong)).statusCode).toBe(422);
    expect((await reset(phone, code)).statusCode).toBe(422);
    const late = await issue(phone);
    await handle.db.update(passwordResets).set({ expiresAt: new Date(0) }).where(eq(passwordResets.userId, me.user.id));
    expect((await reset(phone, late)).statusCode).toBe(422);
  });

  it('пароль сотрудника кодом не сбросить', async () => {
    const res = await call('POST', `/admin/visitors/${encodeURIComponent(TEST_ACCOUNTS[1].phone)}/reset-code`, admin.accessToken);
    expect(res.json().error.code).toBe('STAFF_ONLY_ADMIN');
  });
});

describe('Telegram и уведомления', () => {
  const TOKEN = '123456:abcdefghijklmnopqrstuvwxyz';
  const status = async () => (await call('GET', '/admin/telegram', admin.accessToken)).json<{ bot: string; link: string; chats: { name: string }[] }>();
  const person = (id: number) => ({ chat: { id, type: 'private' }, from: { id, first_name: 'Ерлан' } });

  it('подключает бота, не раскрывая ключ', async () => {
    expect((await call('POST', '/admin/telegram', admin.accessToken, { token: '1:bad' })).statusCode).toBe(422);
    const bad = await call('POST', '/admin/telegram', admin.accessToken, { token: `999:${'x'.repeat(30)}` });
    expect(bad.json().error.code).toBe('TELEGRAM_FAILED');
    const res = await call('POST', '/admin/telegram', admin.accessToken, { token: TOKEN });
    expect(res.json()).toMatchObject({ bot: 'dom_test_bot', chats: [] });
    expect(res.body).not.toContain(TOKEN);
    const sync = await call('GET', '/sync');
    expect(sync.json().content.settings.telegramBot).toBe('dom_test_bot');
    expect(sync.body).not.toContain(TOKEN);
  });

  it('выдаёт код только владельцу номера', async () => {
    const phone = '+77010000700';
    await signUp(phone);
    outside.say({ ...person(50), text: '/start' });
    await wait(() => outside.sent.some((m) => m.chat_id === 50 && m.text.includes('поделитесь')));
    outside.say({ ...person(50), contact: { phone_number: '77010000700', user_id: 51 } });
    await wait(() => outside.sent.some((m) => m.chat_id === 50 && m.text.includes('собственный номер')));
    outside.say({ ...person(50), contact: { phone_number: '77010000700', user_id: 50 } });
    await wait(() => outside.sent.some((m) => m.chat_id === 50 && /Код: \d{6}/.test(m.text)));
    const code = outside.sent.map((m) => /Код: (\d{6})/.exec(m.text)?.[1]).find((c) => c !== undefined) ?? '';
    const res = await call('POST', '/auth/reset', undefined, { phone, code, password: 'from-telegram' });
    expect(res.statusCode).toBe(200);
    // Сотруднику бот код не даёт.
    outside.say({ ...person(60), contact: { phone_number: '77000000002', user_id: 60 } });
    await wait(() => outside.sent.some((m) => m.chat_id === 60 && m.text.includes('аккаунт сотрудника')));
  });

  it('шлёт заказы в подключённый чат и на телефоны сотрудников', async () => {
    const link = (await status()).link.split('admin_')[1];
    outside.say({ ...person(70), text: '/start admin_wrong' });
    await wait(() => outside.sent.some((m) => m.chat_id === 70 && m.text.includes('устарела')));
    outside.say({ ...person(70), text: `/start admin_${link}` });
    await wait(() => outside.sent.some((m) => m.chat_id === 70 && m.text.includes('Готово')));
    expect((await status()).chats).toEqual([{ id: 70, name: 'Ерлан' }]);
    expect((await status()).link).not.toContain(link);

    const token = (name: string) => `ExponentPushToken[${name.padEnd(22, 'x')}]`;
    expect((await call('POST', '/me/push-token', cashier.accessToken, { token: 'мусор' })).statusCode).toBe(422);
    await call('POST', '/me/push-token', cashier.accessToken, { token: token('kassa') });
    await call('POST', '/me/push-token', visitor.accessToken, { token: token('guest') });
    await call('POST', '/me/push-token', visitor.accessToken, { token: token('gone') });
    const ticket = (await order({ HOUSE_ADULT: 1 })).json<TicketDto>();
    const mark = `#${ticket.orderNumber}-АКТ`;
    await wait(() => outside.sent.some((m) => m.chat_id === 70 && m.text.includes(mark)));
    await wait(() => outside.pushed.some((p) => p.title.includes(mark)));
    expect(outside.pushed.filter((p) => p.title.includes(mark)).map((p) => p.to)).toEqual([token('kassa')]);
    expect(outside.sent.at(-1)?.text).not.toContain('7000000001');

    // Рассылка идёт посетителям; адрес удалённого приложения забывается.
    const send = () => call('POST', '/admin/broadcast', admin.accessToken, { title: 'Новый год', body: 'Работаем с 11:00' });
    expect((await send()).json().phones).toBe(2);
    expect((await send()).json().phones).toBe(1);
  });

  it('заказ оформляется, даже если Telegram и уведомления недоступны', async () => {
    outside.broken = true;
    expect((await order({ HOUSE_ADULT: 1 })).statusCode).toBe(201);
    outside.broken = false;
  });
});

describe('копии базы', () => {
  it('восстанавливаются вместе с заказами, лишние удаляются', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'pd-backups-'));
    const secrets = join(dir, 'secrets.json');
    await writeFile(secrets, '{}');
    const target = join(dir, 'copies');
    const backups = new BackupService(target, handle.dump ?? (() => Promise.reject(new Error('нет'))), [secrets]);
    const start = new Date(2027, 0, 1, 3, 0);
    const name = await backups.create(start);
    expect(await backups.createIfDue(new Date(start.getTime() + 60_000))).toBeNull();
    expect(await readdir(join(target, name))).toEqual(['db.tar.gz', 'secrets.json']);

    const copy = new PGlite({ loadDataDir: new Blob([await readFile(join(target, name, 'db.tar.gz'))]) });
    const { rows } = await copy.query<{ n: number }>('select count(*)::int as n from orders');
    expect(rows[0]?.n).toBeGreaterThan(10);
    await copy.close();

    const fast = new BackupService(target, async () => new Blob(['x']), []);
    for (let i = 1; i <= 32; i++) await fast.create(new Date(2027, 1, i, 3, 0));
    expect(await fast.list()).toHaveLength(30);
    await rm(dir, { recursive: true, force: true });
  });
});
