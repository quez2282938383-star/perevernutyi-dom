import { readFile } from 'node:fs/promises';
import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify';
import cors from '@fastify/cors';
import jwt from '@fastify/jwt';
import multipart from '@fastify/multipart';
import rateLimit from '@fastify/rate-limit';
import { z } from 'zod';
import { normalizeCart, type CartQuantities } from '../../shared/cart';
import { formatDate } from '../../shared/dates';
import { formatMoney, formatOrderNumber } from '../../shared/format';
import {
  DOCUMENT_CODES,
  PAYMENT_CODES,
  TARIFF_CODES,
  isStaff,
  type AuthResponse,
  type RoleCode,
  type SyncResponse,
  type UserDto,
} from '../../shared/types';
import type { AppConfig } from './config';
import type { Db } from './db/client';
import { errorReports } from './db/schema';
import { ApiError } from './errors';
import { adminRoutes } from './adminRoutes';
import { deleteAccountPage, PAGE_CSP, privacyPage } from './legal/pages';
import { AuthService } from './services/auth';
import type { BackupService } from './services/backup';
import { PushService } from './services/push';
import { ResetService } from './services/resets';
import { TelegramBot } from './services/telegram';
import { deleteAccount } from './services/privacy';
import { loadContent, loadTariffs } from './services/content';
import { TicketService } from './services/tickets';
import { MAX_UPLOAD_BYTES, UploadStore } from './services/uploads';

declare module '@fastify/jwt' {
  interface FastifyJWT {
    payload: { sub: string; role: RoleCode };
    user: { sub: string; role: RoleCode };
  }
}

const phone = z.string().regex(/^\+7\d{10}$/);
const registerBody = z.object({
  name: z.string().trim().min(2).max(40),
  phone,
  password: z.string().min(8).max(72),
});
const loginBody = z.object({ phone, password: z.string().min(1).max(72) });
const refreshBody = z.object({ refreshToken: z.string().min(1).max(200) });
const profileBody = z.object({
  name: z.string().trim().min(2).max(40),
  phone,
  password: z.string().max(72).optional(),
});
const avatarParams = z.object({ key: z.string().max(60) });
const deleteMeBody = z.object({ password: z.string().min(1).max(72) });
const newPassword = z.string().min(8).max(72);
const passwordBody = z.object({ current: z.string().min(1).max(72), password: newPassword });
const resetBody = z.object({ phone, code: z.string().regex(/^\d{6}$/), password: newPassword });
const pushBody = z.object({ token: z.string().regex(/^Expo(nent)?PushToken\[[\w-]{10,100}\]$/) });
const rescheduleBody = z.object({ visitDate: z.iso.date() });
const langQuery = z.object({ lang: z.enum(['ru', 'kk']).catch('ru').default('ru') });

const itemsSchema = z.array(z.object({ code: z.enum(TARIFF_CODES), qty: z.number().int().min(0).max(999) })).max(50);
const quoteBody = z.object({ items: itemsSchema });
const orderBody = z.object({
  items: itemsSchema,
  documents: z
    .array(z.object({ type: z.enum(DOCUMENT_CODES), key: z.string().max(100) }))
    .max(200)
    .default([]),
  visitDate: z.iso.date(),
  paymentMethod: z.enum(PAYMENT_CODES),
  rulesAccepted: z.boolean().default(false),
  expectedTotal: z.number().int().optional(),
});
const lookupBody = z.union([
  z.object({ qrToken: z.string().min(1).max(1000) }),
  z.object({ code: z.string().regex(/^\d{6}$/) }),
]);
const redeemBody = z.object({ method: z.enum(['qr', 'code']).default('qr') });
const reportBody = z.object({
  title: z.string().trim().min(3).max(120),
  body: z.string().trim().min(10).max(2000),
  meta: z.record(z.string().max(40), z.string().max(200)).default({}),
});
const uuidParams = z.object({ id: z.uuid() });
const intParams = z.object({ id: z.coerce.number().int().positive() });
const syncQuery = z.object({ since: z.string().max(100).optional() });

function toQuantities(items: z.infer<typeof itemsSchema>): CartQuantities {
  const cart: CartQuantities = {};
  for (const { code, qty } of items) cart[code] = (cart[code] ?? 0) + qty;
  return cart;
}

/** Страница администратора: только свои файлы, никакого встроенного кода. */
const ADMIN_CSP =
  "default-src 'none'; style-src 'self'; script-src 'self'; connect-src 'self'; img-src 'self' data:; form-action 'none'; base-uri 'none'; frame-ancestors 'none'";

export interface AppOptions {
  db: Db;
  config: AppConfig;
  logger?: boolean;
  now?: () => number;
  backups?: BackupService | null;
  /** Подменяются в тестах. */
  telegramUrl?: string;
  pushUrl?: string;
}

export async function buildApp({ db, config, logger = false, now, backups = null, telegramUrl, pushUrl }: AppOptions): Promise<FastifyInstance> {
  const app = Fastify({
    // В лог идут только метод, путь и статус: без тел запросов, токенов и телефонов.
    logger: logger
      ? {
          level: 'info',
          serializers: {
            req: (req: FastifyRequest) => ({ method: req.method, url: req.url.split('?')[0] }),
          },
        }
      : false,
    bodyLimit: 256 * 1024,
    trustProxy: config.trustProxy,
  });

  await app.register(cors, { origin: true, methods: ['GET', 'POST', 'PATCH', 'DELETE'] });
  await app.register(jwt, { secret: config.jwtSecret, sign: { expiresIn: '15m' } });
  await app.register(multipart, { limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 } });
  await app.register(rateLimit, {
    max: 300,
    timeWindow: '1 minute',
    errorResponseBuilder: () => new ApiError('RATE_LIMITED'),
  });

  const auth = new AuthService(db, config.jwtRefreshSecret);
  const uploads = new UploadStore(config.uploadsDir);
  const tickets = new TicketService(db, config, uploads, now);
  const resets = new ResetService(db, config.jwtRefreshSecret);
  const telegram = new TelegramBot(db, resets, telegramUrl);
  const push = new PushService(db, pushUrl);
  app.addHook('onReady', () => telegram.start());
  app.addHook('onClose', async () => telegram.stop());

  /** Уведомление не должно задерживать или ломать ответ приложению. */
  const tellStaff = (title: string, body: string): void => {
    void Promise.allSettled([telegram.notify(`${title}\n${body}`), push.toStaff(title, body)]);
  };

  app.setErrorHandler((error: unknown, request, reply) => {
    let known: ApiError;
    if (error instanceof ApiError) known = error;
    else if (error instanceof z.ZodError) {
      const fields = error.issues.map((i): [string, string] => [i.path.join('.') || 'body', i.code]);
      known = new ApiError('VALIDATION', Object.fromEntries(fields));
    } else {
      const status = error instanceof Error && 'statusCode' in error ? error.statusCode : 500;
      if (status === 413) known = new ApiError('FILE_TOO_LARGE');
      else if (typeof status === 'number' && status >= 400 && status < 500) known = new ApiError('VALIDATION');
      else {
        request.log.error({ err: error }, 'unhandled');
        known = new ApiError('INTERNAL');
      }
    }
    return reply.status(known.status).send(known.toBody());
  });
  app.setNotFoundHandler((_request, reply) => {
    const error = new ApiError('NOT_FOUND');
    return reply.status(error.status).send(error.toBody());
  });

  const authenticate = async (request: FastifyRequest): Promise<void> => {
    try {
      await request.jwtVerify();
    } catch {
      throw new ApiError('UNAUTHORIZED');
    }
  };
  const userId = (request: FastifyRequest) => Number(request.user.sub);
  const requireVisitor = async (request: FastifyRequest) => {
    await authenticate(request);
    if (request.user.role !== 'visitor') throw new ApiError('FORBIDDEN');
  };
  // Права сотрудника сверяются с базой: отключённый теряет доступ сразу, не дожидаясь конца сессии.
  const requireStaff = (adminOnly: boolean) => async (request: FastifyRequest) => {
    await authenticate(request);
    const { role } = await auth.getUser(userId(request));
    if (adminOnly ? role !== 'admin' : !isStaff(role)) throw new ApiError('FORBIDDEN');
  };

  const session = async (user: UserDto): Promise<AuthResponse> => ({
    accessToken: app.jwt.sign({ sub: String(user.id), role: user.role }),
    refreshToken: await auth.issueRefresh(user.id),
    user,
  });
  const strictLimit = { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } };

  await app.register(
    async (api) => {
      api.get('/health', async () => ({ ok: true }));

      api.post('/auth/register', strictLimit, async (request, reply) => {
        const user = await auth.register(registerBody.parse(request.body));
        return reply.status(201).send(await session(user));
      });
      api.post('/auth/login', strictLimit, async (request) => {
        const body = loginBody.parse(request.body);
        return session(await auth.login(body.phone, body.password));
      });
      api.post('/auth/refresh', strictLimit, async (request): Promise<AuthResponse> => {
        const { user, refreshToken } = await auth.rotateRefresh(refreshBody.parse(request.body).refreshToken);
        return { accessToken: app.jwt.sign({ sub: String(user.id), role: user.role }), refreshToken, user };
      });
      api.post('/auth/logout', { preHandler: authenticate }, async (request, reply: FastifyReply) => {
        await auth.revokeRefresh(userId(request), refreshBody.parse(request.body).refreshToken);
        return reply.status(204).send();
      });
      api.get('/me', { preHandler: authenticate }, async (request) => auth.getUser(userId(request)));

      api.patch('/me', { ...strictLimit, preHandler: authenticate }, async (request) =>
        auth.updateProfile(userId(request), profileBody.parse(request.body)),
      );
      const replaceAvatar = async (id: number, key: string | null): Promise<UserDto> => {
        const old = await auth.setAvatar(id, key);
        if (old !== null) await uploads.remove(old);
        return auth.getUser(id);
      };
      api.post('/me/avatar', { ...strictLimit, preHandler: authenticate }, async (request) => {
        const file = await request.file();
        if (file === undefined) throw new ApiError('VALIDATION');
        return replaceAvatar(userId(request), await uploads.saveAvatar(await file.toBuffer()));
      });
      api.delete('/me/avatar', { preHandler: authenticate }, async (request) => replaceAvatar(userId(request), null));
      // Имя файла случайное, а при смене фото меняется, поэтому ответ можно кэшировать надолго.
      api.get('/avatars/:key', async (request, reply) => {
        const { data, mime } = await uploads.readAvatar(avatarParams.parse(request.params).key);
        return reply
          .type(mime)
          .header('Cache-Control', 'private, max-age=31536000, immutable')
          .header('X-Content-Type-Options', 'nosniff')
          .send(data);
      });

      // Удаление аккаунта (требование App Store, Google Play и права субъекта по закону РК).
      api.delete('/me', { ...strictLimit, preHandler: authenticate }, async (request, reply) => {
        const id = userId(request);
        await auth.verifyPassword(id, deleteMeBody.parse(request.body).password);
        await deleteAccount(db, uploads, id);
        return reply.status(204).send();
      });
      // То же с веб-страницы /account/delete — без установленного приложения.
      api.post('/account/delete', strictLimit, async (request, reply) => {
        const body = loginBody.parse(request.body);
        const user = await auth.login(body.phone, body.password);
        await deleteAccount(db, uploads, user.id);
        return reply.status(204).send();
      });

      api.post('/me/password', { ...strictLimit, preHandler: authenticate }, async (request) => {
        const id = userId(request);
        const body = passwordBody.parse(request.body);
        await auth.verifyPassword(id, body.current);
        await auth.setPassword(id, body.password);
        // Остальные устройства выходят, это остаётся в аккаунте.
        return session(await auth.getUser(id));
      });
      api.post('/auth/reset', strictLimit, async (request) => {
        const body = resetBody.parse(request.body);
        const id = await resets.consume(body.phone, body.code);
        await auth.setPassword(id, body.password);
        return session(await auth.getUser(id));
      });
      api.post('/me/push-token', { preHandler: authenticate }, async (request, reply) => {
        await push.register(userId(request), pushBody.parse(request.body).token);
        return reply.status(204).send();
      });
      api.post('/push-token/remove', async (request, reply) => {
        await push.unregister(pushBody.parse(request.body).token);
        return reply.status(204).send();
      });

      api.get('/sync', async (request): Promise<SyncResponse> => {
        const { since } = syncQuery.parse(request.query);
        const { version, content } = await loadContent(db);
        return since === version ? { changed: false, version } : { changed: true, version, content };
      });

      api.post('/uploads/document', { preHandler: authenticate }, async (request, reply) => {
        const file = await request.file();
        if (file === undefined) throw new ApiError('VALIDATION');
        return reply.status(201).send({ key: await uploads.save(userId(request), await file.toBuffer()) });
      });

      api.post('/orders/quote', async (request) => {
        const { tariffs } = await loadTariffs(db);
        return normalizeCart(toQuantities(quoteBody.parse(request.body).items), tariffs);
      });
      api.post('/orders', { preHandler: requireVisitor }, async (request, reply) => {
        const body = orderBody.parse(request.body);
        const ticket = await tickets.createOrder(userId(request), { ...body, items: toQuantities(body.items) });
        const contents = ticket.items.map((i) => `${i.title.ru} × ${i.qty}`).join(', ');
        tellStaff(
          `Новый заказ ${formatOrderNumber(ticket.orderNumber)}`,
          `${formatDate(ticket.visitDate)}, ${formatMoney(ticket.totalKzt)}. ${contents}`,
        );
        return reply.status(201).send(ticket);
      });

      api.get('/me/tickets', { preHandler: requireVisitor }, async (request) =>
        tickets.listForUser(userId(request)),
      );
      api.get('/me/tickets/:id', { preHandler: requireVisitor }, async (request) =>
        tickets.getForUser(userId(request), uuidParams.parse(request.params).id),
      );

      api.post('/me/tickets/:id/reschedule', { preHandler: requireVisitor }, async (request) => {
        const { visitDate } = rescheduleBody.parse(request.body);
        const ticket = await tickets.reschedule(userId(request), uuidParams.parse(request.params).id, visitDate);
        tellStaff(`Перенос ${formatOrderNumber(ticket.orderNumber)}`, `Новая дата: ${formatDate(ticket.visitDate)}`);
        return ticket;
      });
      api.post('/me/tickets/:id/cancel', { preHandler: requireVisitor }, async (request) => {
        const ticket = await tickets.cancel(userId(request), uuidParams.parse(request.params).id);
        tellStaff(`Отмена ${formatOrderNumber(ticket.orderNumber)}`, `Визит был на ${formatDate(ticket.visitDate)}`);
        return ticket;
      });

      const cashier = { preHandler: requireStaff(false) };
      await api.register(adminRoutes, {
        prefix: '/admin',
        guard: requireStaff(true),
        userId,
        db,
        auth,
        tickets,
        resets,
        telegram,
        push,
        backups,
        now: now ?? Date.now,
      });
      api.post('/admin/tickets/lookup', cashier, async (request) =>
        tickets.lookup(userId(request), lookupBody.parse(request.body)),
      );
      api.post('/admin/documents/:id/confirm', cashier, async (request, reply) => {
        await tickets.confirmDocument(userId(request), intParams.parse(request.params).id);
        return reply.status(204).send();
      });
      api.get('/admin/documents/:id/file', cashier, async (request, reply) => {
        const { data, mime } = await uploads.read(await tickets.documentFile(intParams.parse(request.params).id));
        return reply.type(mime).header('Cache-Control', 'private, no-store').send(data);
      });
      api.post('/admin/tickets/:id/pay', cashier, async (request, reply) => {
        await tickets.markPaid(userId(request), uuidParams.parse(request.params).id);
        return reply.status(204).send();
      });
      api.post('/admin/tickets/:id/redeem', cashier, async (request) =>
        tickets.redeem(userId(request), uuidParams.parse(request.params).id, redeemBody.parse(request.body ?? {}).method),
      );

      const reportLimit = { config: { rateLimit: { max: 5, timeWindow: '1 minute' } } };
      api.post('/reports', reportLimit, async (request, reply) => {
        const body = reportBody.parse(request.body);
        const hasToken = request.headers.authorization !== undefined;
        const reporter = hasToken
          ? await request.jwtVerify<{ sub: string }>().then(
              (p) => Number(p.sub),
              () => null,
            )
          : null;
        await db.insert(errorReports).values({ ...body, userId: reporter });
        tellStaff(`Сообщение об ошибке: ${body.title}`, body.body);
        return reply.status(201).send({ ok: true });
      });
    },
    { prefix: '/api/v1' },
  );

  // Публичные страницы: ссылки на них указываются в Google Play и App Store.
  const siteBase = (request: FastifyRequest) => `${request.protocol}://${request.host}`;
  const html = (reply: FastifyReply, body: string) =>
    reply
      .type('text/html; charset=utf-8')
      .header('Content-Security-Policy', PAGE_CSP)
      .header('X-Content-Type-Options', 'nosniff')
      .header('Referrer-Policy', 'no-referrer')
      .send(body);
  app.get('/', async (_request, reply) => reply.redirect('/privacy'));
  app.get('/privacy', async (request, reply) =>
    html(reply, privacyPage(langQuery.parse(request.query).lang, config.legal, siteBase(request))),
  );
  const adminFile = (name: string) => readFile(new URL(`./admin/${name}`, import.meta.url), 'utf8');
  app.get('/admin', async (_request, reply) =>
    reply
      .type('text/html; charset=utf-8')
      .header('Content-Security-Policy', ADMIN_CSP)
      .header('X-Content-Type-Options', 'nosniff')
      .header('Referrer-Policy', 'no-referrer')
      .header('Cache-Control', 'no-store')
      .send(await adminFile('index.html')),
  );
  app.get('/admin/app.js', async (_request, reply) =>
    reply.type('text/javascript; charset=utf-8').header('Cache-Control', 'no-cache').send(await adminFile('app.js')),
  );
  app.get('/admin/app.css', async (_request, reply) =>
    reply.type('text/css; charset=utf-8').header('Cache-Control', 'no-cache').send(await adminFile('app.css')),
  );
  app.get('/account/delete', async (request, reply) =>
    html(reply, deleteAccountPage(langQuery.parse(request.query).lang)),
  );

  return app;
}
