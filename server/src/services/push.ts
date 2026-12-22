import { and, eq, inArray, isNull, ne } from 'drizzle-orm';
import { z } from 'zod';
import type { RoleCode } from '../../../shared/types';
import type { Db } from '../db/client';
import * as s from '../db/schema';

const CHUNK = 100;
const receiptSchema = z.object({
  data: z.array(z.object({ status: z.string(), message: z.string().optional(), details: z.object({ error: z.string().optional() }).optional() })),
});

/** Уведомления на телефоны через бесплатный сервис Expo. */
export class PushService {
  constructor(
    private readonly db: Db,
    private readonly url = 'https://exp.host/--/api/v2/push/send',
  ) {}

  /** Телефон принадлежит тому, кто вошёл на нём последним. */
  async register(userId: number, token: string): Promise<void> {
    await this.db
      .insert(s.pushTokens)
      .values({ token, userId })
      .onConflictDoUpdate({ target: s.pushTokens.token, set: { userId } });
  }

  async unregister(token: string): Promise<void> {
    await this.db.delete(s.pushTokens).where(eq(s.pushTokens.token, token));
  }

  async toStaff(title: string, body: string): Promise<void> {
    await this.send(await this.tokens('staff'), title, body, '/qr');
  }

  /** Рассылка посетителям: число телефонов и первая ошибка сервиса Expo, если она была. */
  async toVisitors(title: string, body: string): Promise<{ phones: number; error: string | null }> {
    const tokens = await this.tokens('visitor');
    return { phones: tokens.length, error: await this.send(tokens, title, body, '/home') };
  }

  async count(): Promise<{ phones: number; staff: number }> {
    return { phones: (await this.tokens('visitor')).length, staff: (await this.tokens('staff')).length };
  }

  private async tokens(audience: 'staff' | 'visitor'): Promise<string[]> {
    const visitor: RoleCode = 'visitor';
    const rows = await this.db
      .select({ token: s.pushTokens.token })
      .from(s.pushTokens)
      .innerJoin(s.users, eq(s.pushTokens.userId, s.users.id))
      .innerJoin(s.roles, eq(s.users.roleId, s.roles.id))
      .where(and(isNull(s.users.disabledAt), audience === 'visitor' ? eq(s.roles.code, visitor) : ne(s.roles.code, visitor)));
    return rows.map((r) => r.token);
  }

  private async send(tokens: string[], title: string, body: string, path: string): Promise<string | null> {
    let problem: string | null = null;
    for (let i = 0; i < tokens.length; i += CHUNK) {
      const part = tokens.slice(i, i + CHUNK);
      const response = await fetch(this.url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(part.map((to) => ({ to, title, body, sound: 'default', channelId: 'default', data: { path } }))),
        signal: AbortSignal.timeout(15_000),
      });
      const parsed = receiptSchema.safeParse(await response.json());
      if (!parsed.success) {
        problem ??= `Expo: HTTP ${response.status}`;
        continue;
      }
      // Приложение удалено с телефона — адрес больше не нужен.
      const failed = parsed.data.data.find((r) => r.status === 'error' && r.details?.error !== 'DeviceNotRegistered');
      if (failed !== undefined) problem ??= failed.message ?? failed.details?.error ?? 'Expo: ошибка';
      const gone = part.filter((_, n) => parsed.data.data[n]?.details?.error === 'DeviceNotRegistered');
      if (gone.length > 0) await this.db.delete(s.pushTokens).where(inArray(s.pushTokens.token, gone));
    }
    return problem;
  }
}
