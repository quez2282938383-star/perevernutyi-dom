import { and, asc, eq, ilike, isNull, ne, or } from 'drizzle-orm';
import bcrypt from 'bcryptjs';
import { displayPhone } from '../../../shared/format';
import type { RoleCode } from '../../../shared/types';
import type { Db } from '../db/client';
import * as s from '../db/schema';
import { BCRYPT_COST } from '../db/seed';
import { ApiError } from '../errors';
import { contains } from './adminLists';
import type { AuthService } from './auth';

export type StaffRole = Exclude<RoleCode, 'visitor'>;

export class StaffService {
  constructor(
    private readonly db: Db,
    private readonly auth: AuthService,
  ) {}

  async list() {
    const rows = await this.db
      .select({ id: s.users.id, name: s.users.name, phone: s.users.phone, role: s.roles.code, disabledAt: s.users.disabledAt })
      .from(s.users)
      .innerJoin(s.roles, eq(s.users.roleId, s.roles.id))
      .where(ne(s.roles.code, 'visitor'))
      .orderBy(asc(s.users.id));
    return rows
      .filter((r) => r.phone.startsWith('+'))
      .map(({ disabledAt, phone, ...r }) => ({ ...r, phone: displayPhone(phone), disabled: disabledAt !== null }));
  }

  private async roleId(code: RoleCode): Promise<number> {
    const [role] = await this.db.select().from(s.roles).where(eq(s.roles.code, code));
    if (role === undefined) throw new ApiError('INTERNAL');
    return role.id;
  }

  async add(input: { name: string; phone: string; password: string; role: StaffRole }): Promise<void> {
    const passwordHash = await bcrypt.hash(input.password, BCRYPT_COST);
    const created = await this.db
      .insert(s.users)
      .values({ name: input.name, phone: input.phone, passwordHash, roleId: await this.roleId(input.role), pdConsentAt: new Date() })
      .onConflictDoNothing({ target: s.users.phone })
      .returning({ id: s.users.id });
    if (created.length === 0) throw new ApiError('PHONE_TAKEN');
  }

  async update(
    adminId: number,
    id: number,
    input: { password?: string | undefined; role?: StaffRole | undefined; disabled?: boolean | undefined },
  ): Promise<void> {
    const target = (await this.list()).find((u) => u.id === id);
    if (target === undefined) throw new ApiError('NOT_FOUND');
    // Себя нельзя отключить или понизить: иначе в панель не войдёт никто.
    if (id === adminId && (input.disabled === true || (input.role !== undefined && input.role !== 'admin'))) {
      throw new ApiError('STAFF_SELF');
    }
    if (input.password !== undefined) await this.auth.setPassword(id, input.password);
    if (input.role !== undefined) {
      await this.db.update(s.users).set({ roleId: await this.roleId(input.role) }).where(eq(s.users.id, id));
    }
    if (input.disabled !== undefined) {
      await this.db.update(s.users).set({ disabledAt: input.disabled ? new Date() : null }).where(eq(s.users.id, id));
      if (input.disabled) {
        await this.db.delete(s.refreshTokens).where(eq(s.refreshTokens.userId, id));
        await this.db.delete(s.pushTokens).where(eq(s.pushTokens.userId, id));
      }
    }
  }

  /** Посетители для выдачи кода восстановления. */
  async findVisitors(q: string) {
    const digits = q.replace(/\D/g, '');
    const phone = digits.length === 11 && digits.startsWith('8') ? digits.slice(1) : digits;
    const rows = await this.db
      .select({ id: s.users.id, name: s.users.name, phone: s.users.phone })
      .from(s.users)
      .innerJoin(s.roles, eq(s.users.roleId, s.roles.id))
      .where(
        and(
          eq(s.roles.code, 'visitor'),
          isNull(s.users.disabledAt),
          ilike(s.users.phone, '+%'),
          or(ilike(s.users.name, contains(q)), phone.length >= 4 ? ilike(s.users.phone, contains(phone)) : undefined),
        ),
      )
      .orderBy(asc(s.users.name))
      .limit(20);
    return rows.map((r) => ({ ...r, phoneText: displayPhone(r.phone) }));
  }
}
