import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { aqtauDate, parseHours } from '../../shared/dates';
import type { Db } from './db/client';
import { ApiError } from './errors';
import { TEXT_FIELDS, addFaq, loadEditable, removeFaq, saveSettings, updatePrice, updateText, type TextKind } from './services/adminContent';
import { listReports } from './services/adminLists';
import type { AuthService } from './services/auth';
import type { BackupService } from './services/backup';
import type { PushService } from './services/push';
import type { ResetService } from './services/resets';
import { StaffService } from './services/staff';
import { dailyStats, exportXlsx } from './services/stats';
import type { TelegramBot } from './services/telegram';
import type { TicketService } from './services/tickets';

/** Код, который администратор передаёт сам, живёт дольше: человек может ответить не сразу. */
const ADMIN_RESET_MINUTES = 60;
const MAX_PERIOD_DAYS = 400;

const listQuery = z.object({
  q: z.string().trim().max(60).default(''),
  status: z.enum(['active', 'used', 'expired', 'cancelled']).optional(),
  offset: z.coerce.number().int().min(0).max(1_000_000).default(0),
});
const periodQuery = z
  .object({ from: z.iso.date(), to: z.iso.date() })
  .refine((p) => p.from <= p.to && Date.parse(p.to) - Date.parse(p.from) <= MAX_PERIOD_DAYS * 86_400_000);
const idParams = z.object({ id: z.coerce.number().int().positive() });
const text = z.string().trim().min(1).max(4000);
const phone = z.string().regex(/^\+7\d{10}$/);
const hours = z.string().trim().refine((v) => parseHours(v) !== null);
const settingsBody = z
  .object({
    phone,
    whatsapp: phone,
    instagram: z.string().trim().regex(/^[\w.]{1,30}$/),
    dgis_url: z.url({ protocol: /^https$/ }),
    hours_weekdays: hours,
    hours_weekend: hours,
    last_entry_min: z.coerce.number().int().min(0).max(600).transform(String),
    closed_dates: z
      .array(z.iso.date())
      .max(400)
      .transform((dates) => JSON.stringify([...new Set(dates)].sort())),
    legend_ru: text,
    legend_kk: text,
  })
  .partial();
const staffRole = z.enum(['cashier', 'admin']);
const staffBody = z.object({ name: z.string().trim().min(2).max(40), phone, password: z.string().min(8).max(72), role: staffRole });
const staffPatch = z.object({ password: z.string().min(8).max(72), role: staffRole, disabled: z.boolean() }).partial();
const broadcastBody = z.object({ title: z.string().trim().min(3).max(60), body: z.string().trim().min(3).max(180) });
const kinds = Object.keys(TEXT_FIELDS) as [TextKind, ...TextKind[]];

export interface AdminDeps {
  guard: (request: FastifyRequest) => Promise<void>;
  userId: (request: FastifyRequest) => number;
  db: Db;
  auth: AuthService;
  tickets: TicketService;
  resets: ResetService;
  telegram: TelegramBot;
  push: PushService;
  backups: BackupService | null;
  now: () => number;
}

/** Всё, что доступно только администратору. */
export async function adminRoutes(api: FastifyInstance, deps: AdminDeps): Promise<void> {
  const { db, tickets, resets, telegram, push, backups, userId, now } = deps;
  const staff = new StaffService(db, deps.auth);
  api.addHook('preHandler', deps.guard);

  api.get('/orders', async (request) => {
    const { q, status, offset } = listQuery.parse(request.query);
    return tickets.listOrders({ q, status, offset });
  });
  api.get('/reports', async (request) => listReports(db, listQuery.parse(request.query).offset));

  api.get('/stats', async (request) => {
    await tickets.refresh();
    return { days: await dailyStats(db, periodQuery.parse(request.query)) };
  });
  api.get('/export', async (request, reply) => {
    await tickets.refresh();
    return reply
      .type('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
      .header('Cache-Control', 'no-store')
      .send(await exportXlsx(db, periodQuery.parse(request.query)));
  });

  api.get('/content', async () => loadEditable(db, now()));
  api.patch('/tariffs/:id/price', async (request, reply) => {
    const { price } = z.object({ price: z.number().int().min(0).max(1_000_000) }).parse(request.body);
    await updatePrice(db, idParams.parse(request.params).id, price);
    return reply.status(204).send();
  });
  api.patch('/texts/:kind/:id', async (request, reply) => {
    const { kind, id } = idParams.extend({ kind: z.enum(kinds) }).parse(request.params);
    await updateText(db, kind, id, z.record(z.string(), text).parse(request.body));
    return reply.status(204).send();
  });
  api.post('/faq', async (request, reply) => {
    await addFaq(db, z.object({ qRu: text, qKk: text, aRu: text, aKk: text }).parse(request.body));
    return reply.status(204).send();
  });
  api.delete('/faq/:id', async (request, reply) => {
    await removeFaq(db, idParams.parse(request.params).id);
    return reply.status(204).send();
  });
  api.patch('/settings', async (request, reply) => {
    const values = Object.entries(settingsBody.parse(request.body)).filter((e): e is [string, string] => e[1] !== undefined);
    if (values.length === 0) throw new ApiError('VALIDATION');
    await saveSettings(db, Object.fromEntries(values));
    return reply.status(204).send();
  });

  api.get('/staff', async (request) => ({ me: userId(request), items: await staff.list() }));
  api.post('/staff', async (request, reply) => {
    await staff.add(staffBody.parse(request.body));
    return reply.status(204).send();
  });
  api.patch('/staff/:id', async (request, reply) => {
    await staff.update(userId(request), idParams.parse(request.params).id, staffPatch.parse(request.body));
    return reply.status(204).send();
  });

  api.get('/visitors', async (request) => {
    const { q } = listQuery.parse(request.query);
    return { items: q.length < 2 ? [] : await staff.findVisitors(q) };
  });
  api.post('/visitors/:phone/reset-code', async (request) => {
    const target = await resets.findVisitor(z.object({ phone }).parse(request.params).phone);
    if (target === null) throw new ApiError('NOT_FOUND');
    if (target === 'staff') throw new ApiError('STAFF_ONLY_ADMIN');
    return { code: await resets.issue(target.id, ADMIN_RESET_MINUTES, false), minutes: ADMIN_RESET_MINUTES };
  });

  api.get('/telegram', async () => telegram.status());
  api.post('/telegram', async (request) => {
    const { token } = z.object({ token: z.string().trim().regex(/^\d+:[\w-]{20,}$/) }).parse(request.body);
    return telegram.connect(token);
  });
  api.delete('/telegram', async () => telegram.disconnect());
  api.delete('/telegram/chats/:id', async (request) =>
    telegram.removeChat(z.object({ id: z.coerce.number().int() }).parse(request.params).id),
  );

  api.get('/broadcast', async () => push.count());
  api.post('/broadcast', async (request) => {
    const { title, body } = broadcastBody.parse(request.body);
    return push.toVisitors(title, body);
  });

  api.get('/backups', async () => ({ dir: backups?.dir ?? null, items: (await backups?.list())?.reverse() ?? [], today: aqtauDate(now()) }));
  api.post('/backups', async () => {
    if (backups === null) throw new ApiError('NOT_FOUND');
    return { name: await backups.create() };
  });
}
