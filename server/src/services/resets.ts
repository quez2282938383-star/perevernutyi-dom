import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import { and, desc, eq, gt, sql } from 'drizzle-orm';
import type { Db } from '../db/client';
import * as s from '../db/schema';
import { ApiError } from '../errors';

const MAX_ATTEMPTS = 5;
const COOLDOWN_MS = 60_000;

/** Одноразовые коды: их выдаёт Telegram-бот или администратор. */
export class ResetService {
  constructor(
    private readonly db: Db,
    private readonly secret: string,
  ) {}

  private hash(userId: number, code: string): string {
    return createHmac('sha256', this.secret).update(`reset:${userId}:${code}`).digest('hex');
  }

  /** Посетитель по номеру. Сотрудникам пароль меняет только администратор. */
  async findVisitor(phone: string): Promise<{ id: number } | 'staff' | null> {
    const [row] = await this.db
      .select({ id: s.users.id, role: s.roles.code })
      .from(s.users)
      .innerJoin(s.roles, eq(s.users.roleId, s.roles.id))
      .where(eq(s.users.phone, phone));
    if (row === undefined) return null;
    return row.role === 'visitor' ? { id: row.id } : 'staff';
  }

  /** Прежний код перестаёт действовать. null — код только что выдавали. */
  async issue(userId: number, minutes: number, cooldown: boolean): Promise<string | null> {
    if (cooldown) {
      const [recent] = await this.db
        .select({ id: s.passwordResets.id })
        .from(s.passwordResets)
        .where(and(eq(s.passwordResets.userId, userId), gt(s.passwordResets.createdAt, new Date(Date.now() - COOLDOWN_MS))));
      if (recent !== undefined) return null;
    }
    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    await this.db.transaction(async (tx) => {
      await tx.delete(s.passwordResets).where(eq(s.passwordResets.userId, userId));
      await tx
        .insert(s.passwordResets)
        .values({ userId, codeHash: this.hash(userId, code), expiresAt: new Date(Date.now() + minutes * 60_000) });
    });
    return code;
  }

  /** Возвращает владельца кода. Все неудачи выглядят одинаково, чтобы по ним нельзя было узнать номера. */
  async consume(phone: string, code: string): Promise<number> {
    const user = await this.findVisitor(phone);
    if (user === null || user === 'staff') throw new ApiError('RESET_CODE_INVALID');
    const [reset] = await this.db
      .select()
      .from(s.passwordResets)
      .where(and(eq(s.passwordResets.userId, user.id), gt(s.passwordResets.expiresAt, new Date())))
      .orderBy(desc(s.passwordResets.id));
    if (reset === undefined) throw new ApiError('RESET_CODE_INVALID');
    // Попытка списывается одним запросом до сверки: параллельный перебор лимит не обойдёт.
    const [spent] = await this.db
      .update(s.passwordResets)
      .set({ attempts: sql`${s.passwordResets.attempts} + 1` })
      .where(and(eq(s.passwordResets.id, reset.id), sql`${s.passwordResets.attempts} < ${MAX_ATTEMPTS}`))
      .returning({ id: s.passwordResets.id });
    const expected = Buffer.from(reset.codeHash, 'hex');
    const actual = Buffer.from(this.hash(user.id, code), 'hex');
    if (spent === undefined || !timingSafeEqual(expected, actual)) throw new ApiError('RESET_CODE_INVALID');
    const used = await this.db
      .delete(s.passwordResets)
      .where(eq(s.passwordResets.id, reset.id))
      .returning({ id: s.passwordResets.id });
    if (used.length === 0) throw new ApiError('RESET_CODE_INVALID');
    return user.id;
  }
}
