import { createHmac } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { and, eq, gt, isNull, or } from 'drizzle-orm';
import { nanoid } from 'nanoid';
import type { RoleCode, UserDto } from '../../../shared/types';
import type { Db } from '../db/client';
import * as s from '../db/schema';
import { BCRYPT_COST } from '../db/seed';
import { ApiError } from '../errors';

const MAX_ATTEMPTS = 5;
const LOCK_MS = 15 * 60 * 1000;
const REFRESH_TTL_MS = 30 * 24 * 60 * 60 * 1000;
/** Если ответ на обновление потерялся в сети, старый токен можно повторить в течение минуты. */
const REUSE_GRACE_MS = 60 * 1000;

interface Attempts {
  count: number;
  first: number;
}

export class AuthService {
  /** Попытки по незарегистрированным номерам: ведём себя так же, как с настоящими. */
  private readonly unknownPhones = new Map<string, Attempts>();
  private readonly dummyHash = bcrypt.hash(nanoid(), BCRYPT_COST);

  constructor(
    private readonly db: Db,
    private readonly refreshSecret: string,
  ) {}

  async register(input: { name: string; phone: string; password: string }): Promise<UserDto> {
    const [role] = await this.db.select().from(s.roles).where(eq(s.roles.code, 'visitor'));
    if (role === undefined) throw new ApiError('INTERNAL');
    const passwordHash = await bcrypt.hash(input.password, BCRYPT_COST);
    const [created] = await this.db
      .insert(s.users)
      .values({ name: input.name, phone: input.phone, passwordHash, roleId: role.id, pdConsentAt: new Date() })
      .onConflictDoNothing({ target: s.users.phone })
      .returning();
    if (created === undefined) throw new ApiError('PHONE_TAKEN');
    return toUser(created, 'visitor');
  }

  async login(phone: string, password: string): Promise<UserDto> {
    const now = Date.now();
    const [row] = await this.db
      .select({ user: s.users, role: s.roles.code })
      .from(s.users)
      .innerJoin(s.roles, eq(s.users.roleId, s.roles.id))
      .where(eq(s.users.phone, phone));

    if (row === undefined) {
      await this.rejectUnknown(phone, password, now);
      throw new ApiError('INVALID_CREDENTIALS');
    }
    const { user } = row;
    if (user.lockedUntil !== null && user.lockedUntil.getTime() > now) throw new ApiError('TOO_MANY_ATTEMPTS');

    if (!(await bcrypt.compare(password, user.passwordHash))) {
      const recent = user.lockedUntil === null && now - user.updatedAt.getTime() < LOCK_MS;
      const failedLogins = (recent ? user.failedLogins : 0) + 1;
      const lockedUntil = failedLogins >= MAX_ATTEMPTS ? new Date(now + LOCK_MS) : null;
      await this.db
        .update(s.users)
        .set({ failedLogins, lockedUntil, updatedAt: new Date(now) })
        .where(eq(s.users.id, user.id));
      throw new ApiError('INVALID_CREDENTIALS');
    }

    if (user.disabledAt !== null) throw new ApiError('ACCOUNT_DISABLED');
    if (user.failedLogins > 0 || user.lockedUntil !== null) {
      await this.db.update(s.users).set({ failedLogins: 0, lockedUntil: null }).where(eq(s.users.id, user.id));
    }
    return toUser(user, row.role);
  }

  private async rejectUnknown(phone: string, password: string, now: number): Promise<void> {
    for (const [key, value] of this.unknownPhones) {
      if (now - value.first > LOCK_MS) this.unknownPhones.delete(key);
    }
    const attempts = this.unknownPhones.get(phone) ?? { count: 0, first: now };
    if (attempts.count >= MAX_ATTEMPTS) throw new ApiError('TOO_MANY_ATTEMPTS');
    this.unknownPhones.set(phone, { count: attempts.count + 1, first: attempts.first });
    await bcrypt.compare(password, await this.dummyHash);
  }

  async getUser(id: number): Promise<UserDto> {
    const [row] = await this.db
      .select({ user: s.users, role: s.roles.code })
      .from(s.users)
      .innerJoin(s.roles, eq(s.users.roleId, s.roles.id))
      .where(eq(s.users.id, id));
    if (row === undefined || row.user.disabledAt !== null) throw new ApiError('UNAUTHORIZED');
    return toUser(row.user, row.role);
  }

  /** Повторная проверка пароля перед необратимым действием (удаление аккаунта). */
  async verifyPassword(userId: number, password: string): Promise<void> {
    const [user] = await this.db
      .select({ phone: s.users.phone })
      .from(s.users)
      .where(eq(s.users.id, userId));
    if (user === undefined) throw new ApiError('UNAUTHORIZED');
    // Через login: работают те же счётчик попыток и блокировка на 15 минут.
    // Код ошибки другой: 401 приложение поняло бы как истёкшую сессию.
    await this.login(user.phone, password).catch((error: unknown) => {
      throw error instanceof ApiError && error.code === 'INVALID_CREDENTIALS' ? new ApiError('WRONG_PASSWORD') : error;
    });
  }

  /** Новый пароль завершает вход на остальных устройствах. */
  async setPassword(userId: number, password: string): Promise<void> {
    const passwordHash = await bcrypt.hash(password, BCRYPT_COST);
    await this.db
      .update(s.users)
      .set({ passwordHash, failedLogins: 0, lockedUntil: null, updatedAt: new Date() })
      .where(eq(s.users.id, userId));
    await this.db.delete(s.refreshTokens).where(eq(s.refreshTokens.userId, userId));
  }

  /** Имя меняется сразу. Номер — это логин, поэтому для его смены нужен пароль. */
  async updateProfile(userId: number, input: { name: string; phone: string; password?: string | undefined }): Promise<UserDto> {
    const current = await this.getUser(userId);
    if (input.phone !== current.phone) {
      await this.verifyPassword(userId, input.password ?? '');
      const [taken] = await this.db.select({ id: s.users.id }).from(s.users).where(eq(s.users.phone, input.phone));
      if (taken !== undefined) throw new ApiError('PHONE_TAKEN');
    }
    await this.db
      .update(s.users)
      .set({ name: input.name, phone: input.phone, updatedAt: new Date() })
      .where(eq(s.users.id, userId));
    return this.getUser(userId);
  }

  /** Возвращает прежний ключ, чтобы удалить старый файл. */
  async setAvatar(userId: number, key: string | null): Promise<string | null> {
    const { avatar } = await this.getUser(userId);
    await this.db.update(s.users).set({ avatarKey: key }).where(eq(s.users.id, userId));
    return avatar;
  }

  private hash(token: string): string {
    return createHmac('sha256', this.refreshSecret).update(token).digest('hex');
  }

  async issueRefresh(userId: number): Promise<string> {
    const token = nanoid(64);
    await this.db.insert(s.refreshTokens).values({
      userId,
      tokenHash: this.hash(token),
      expiresAt: new Date(Date.now() + REFRESH_TTL_MS),
    });
    return token;
  }

  async rotateRefresh(token: string): Promise<{ user: UserDto; refreshToken: string }> {
    const now = Date.now();
    const [row] = await this.db
      .select()
      .from(s.refreshTokens)
      .where(
        and(
          eq(s.refreshTokens.tokenHash, this.hash(token)),
          gt(s.refreshTokens.expiresAt, new Date(now)),
          or(isNull(s.refreshTokens.revokedAt), gt(s.refreshTokens.revokedAt, new Date(now - REUSE_GRACE_MS))),
        ),
      );
    if (row === undefined) throw new ApiError('UNAUTHORIZED');
    if (row.revokedAt === null) {
      await this.db.update(s.refreshTokens).set({ revokedAt: new Date(now) }).where(eq(s.refreshTokens.id, row.id));
    }
    return { user: await this.getUser(row.userId), refreshToken: await this.issueRefresh(row.userId) };
  }

  /** Выход: токен удаляется сразу, без минутного запаса на повтор. */
  async revokeRefresh(userId: number, token: string): Promise<void> {
    await this.db
      .delete(s.refreshTokens)
      .where(and(eq(s.refreshTokens.userId, userId), eq(s.refreshTokens.tokenHash, this.hash(token))));
  }
}

function toUser(user: typeof s.users.$inferSelect, role: string): UserDto {
  return { id: user.id, name: user.name, phone: user.phone, role: toRole(role), avatar: user.avatarKey };
}

function toRole(code: string): RoleCode {
  return code === 'cashier' || code === 'admin' ? code : 'visitor';
}
