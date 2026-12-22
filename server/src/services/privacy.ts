import { and, eq, inArray, lt } from 'drizzle-orm';
import { nanoid } from 'nanoid';
import { addDays, aqtauDate } from '../../../shared/dates';
import type { Db } from '../db/client';
import * as s from '../db/schema';
import type { UploadStore } from './uploads';

/** Фото льготных документов хранятся 30 дней после даты визита. */
export const DOCUMENT_RETENTION_DAYS = 30;
/** Сообщения об ошибках хранятся 1 год. */
export const REPORT_RETENTION_DAYS = 365;

const DELETED_NAME = 'Удалённый аккаунт';

/**
 * Удаление аккаунта по запросу пользователя.
 *
 * Имя, телефон, пароль и аватар стираются, сессии и фото документов удаляются,
 * активные билеты аннулируются. Сами заказы остаются обезличенными:
 * сумма и состав нужны для бухгалтерского и налогового учёта, но связать
 * их с человеком после удаления уже нельзя.
 */
export async function deleteAccount(db: Db, uploads: UploadStore, userId: number): Promise<void> {
  const fileKeys = await db.transaction(async (tx) => {
    const orderIds = (await tx.select({ id: s.orders.id }).from(s.orders).where(eq(s.orders.userId, userId))).map(
      (o) => o.id,
    );
    let keys: string[] = [];
    if (orderIds.length > 0) {
      const docs = await tx
        .select({ id: s.discountDocuments.id, key: s.discountDocuments.fileKey })
        .from(s.discountDocuments)
        .innerJoin(s.orderItems, eq(s.discountDocuments.orderItemId, s.orderItems.id))
        .where(inArray(s.orderItems.orderId, orderIds));
      keys = docs.map((d) => d.key);
      if (docs.length > 0) {
        await tx.delete(s.discountDocuments).where(
          inArray(
            s.discountDocuments.id,
            docs.map((d) => d.id),
          ),
        );
      }
      await tx
        .update(s.tickets)
        .set({ status: 'cancelled' })
        .where(and(inArray(s.tickets.orderId, orderIds), eq(s.tickets.status, 'active')));
    }
    const [user] = await tx.select({ avatar: s.users.avatarKey }).from(s.users).where(eq(s.users.id, userId));
    if (user?.avatar) keys.push(user.avatar);
    await tx.delete(s.refreshTokens).where(eq(s.refreshTokens.userId, userId));
    await tx.delete(s.passwordResets).where(eq(s.passwordResets.userId, userId));
    await tx.delete(s.pushTokens).where(eq(s.pushTokens.userId, userId));
    await tx.update(s.errorReports).set({ userId: null }).where(eq(s.errorReports.userId, userId));
    await tx
      .update(s.users)
      .set({
        name: DELETED_NAME,
        // Уникальная заглушка вместо номера: войти по ней невозможно (не проходит формат +7XXXXXXXXXX).
        phone: `deleted:${userId}:${nanoid(8)}`,
        // Не bcrypt-хеш: ни один пароль с ним не совпадёт.
        passwordHash: '!deleted',
        avatarKey: null,
        failedLogins: 0,
        lockedUntil: null,
        updatedAt: new Date(),
      })
      .where(eq(s.users.id, userId));
    return keys;
  });
  const files = new Set([...fileKeys, ...(await uploads.documentsOf(userId))]);
  await Promise.all([...files].map((key) => uploads.remove(key)));
}

/** Плановая очистка: старые фото документов и старые сообщения об ошибках. */
export async function purgeExpired(
  db: Db,
  uploads: UploadStore,
  now: number = Date.now(),
): Promise<{ documents: number; reports: number }> {
  const lastVisitToKeep = addDays(aqtauDate(now), -DOCUMENT_RETENTION_DAYS);
  const expired = await db
    .select({ id: s.discountDocuments.id, key: s.discountDocuments.fileKey })
    .from(s.discountDocuments)
    .innerJoin(s.orderItems, eq(s.discountDocuments.orderItemId, s.orderItems.id))
    .innerJoin(s.orders, eq(s.orderItems.orderId, s.orders.id))
    .where(lt(s.orders.visitDate, lastVisitToKeep));
  if (expired.length > 0) {
    await db.delete(s.discountDocuments).where(
      inArray(
        s.discountDocuments.id,
        expired.map((d) => d.id),
      ),
    );
    await Promise.all(expired.map((d) => uploads.remove(d.key)));
  }
  const reportCutoff = new Date(now - REPORT_RETENTION_DAYS * 24 * 60 * 60 * 1000);
  const reports = await db
    .delete(s.errorReports)
    .where(lt(s.errorReports.createdAt, reportCutoff))
    .returning({ id: s.errorReports.id });
  return { documents: expired.length, reports: reports.length };
}
