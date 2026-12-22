import bcrypt from 'bcryptjs';
import { DOCUMENT_TITLES, FAQ, LOCATIONS, PAYMENT_TITLES, RULES, SETTINGS, TARIFFS } from '../../../shared/content';
import { DOCUMENT_CODES, PAYMENT_CODES } from '../../../shared/types';
import type { Db } from './client';
import * as s from './schema';

export const BCRYPT_COST = 12;

export const TEST_ACCOUNTS = [
  { name: 'Посетитель', phone: '+77000000001', password: 'visitor123', role: 'visitor' },
  { name: 'Кассир', phone: '+77000000002', password: 'cashier123', role: 'cashier' },
] as const;

function required<T>(value: T | undefined, what: string): T {
  if (value === undefined) throw new Error(`Сид: не найдено «${what}»`);
  return value;
}

/** Заполняет пустую базу. Возвращает false, если данные уже есть. */
export async function seedIfEmpty(db: Db, options: { testAccounts: boolean }): Promise<boolean> {
  const existing = await db.select({ id: s.roles.id }).from(s.roles).limit(1);
  if (existing.length > 0) return false;

  const accounts = options.testAccounts
    ? await Promise.all(
        TEST_ACCOUNTS.map(async (a) => ({ ...a, hash: await bcrypt.hash(a.password, BCRYPT_COST) })),
      )
    : [];

  await db.transaction(async (tx) => {
    const roleRows = await tx
      .insert(s.roles)
      .values([
        { code: 'visitor', titleRu: 'Посетитель', titleKk: 'Келуші' },
        { code: 'cashier', titleRu: 'Кассир', titleKk: 'Кассир' },
        { code: 'admin', titleRu: 'Администратор', titleKk: 'Әкімші' },
      ])
      .returning();
    for (const a of accounts) {
      await tx.insert(s.users).values({
        name: a.name,
        phone: a.phone,
        passwordHash: a.hash,
        roleId: required(roleRows.find((r) => r.code === a.role), a.role).id,
        pdConsentAt: new Date(),
      });
    }

    const attractionRows = await tx
      .insert(s.attractions)
      .values([
        { code: 'HOUSE', titleRu: 'Перевёрнутый дом', titleKk: 'Төңкерілген үй', minAge: 4, durationMin: 60 },
        { code: 'TUNNEL', titleRu: 'Тоннель', titleKk: 'Тоннель', minAge: 7, durationMin: 4 },
      ])
      .returning();
    const groupRows = await tx
      .insert(s.tariffGroups)
      .values([
        { code: 'TICKETS', titleRu: 'Билеты', titleKk: 'Билеттер', sort: 1 },
        { code: 'PHOTO', titleRu: 'Сувенирные фотоуслуги', titleKk: 'Кәдесый фотоқызметтері', sort: 2 },
      ])
      .returning();

    await tx.insert(s.tariffs).values(
      TARIFFS.map((t) => ({
        code: t.code,
        groupId: required(groupRows.find((g) => g.code === t.group), t.group).id,
        attractionId: attractionRows.find((a) => a.code === t.attraction)?.id ?? null,
        titleRu: t.title.ru,
        titleKk: t.title.kk,
        subtitleRu: t.subtitle?.ru ?? null,
        subtitleKk: t.subtitle?.kk ?? null,
        ticketTitleRu: t.ticketTitle.ru,
        ticketTitleKk: t.ticketTitle.kk,
        priceKzt: t.price,
        priceSuffixRu: t.priceSuffix?.ru ?? null,
        priceSuffixKk: t.priceSuffix?.kk ?? null,
        minQty: t.minQty,
        freeCompanion: t.freeCompanion,
        requiresDocument: t.requiresDocument,
        requiresHouse: t.requiresHouse,
        badgeRu: t.badge?.ru ?? null,
        badgeKk: t.badge?.kk ?? null,
        sort: t.sort,
      })),
    );

    await tx
      .insert(s.paymentMethods)
      .values(PAYMENT_CODES.map((code, i) => ({ code, title: PAYMENT_TITLES[code], sort: i + 1 })));
    await tx
      .insert(s.documentTypes)
      .values(DOCUMENT_CODES.map((code) => ({ code, titleRu: DOCUMENT_TITLES[code].ru, titleKk: DOCUMENT_TITLES[code].kk })));

    for (const loc of LOCATIONS) {
      const [row] = await tx
        .insert(s.locations)
        .values({
          code: loc.code,
          sort: loc.sort,
          titleRu: loc.title.ru,
          titleKk: loc.title.kk,
          shortRu: loc.short.ru,
          shortKk: loc.short.kk,
          descRu: loc.desc.ru,
          descKk: loc.desc.kk,
          imageKey: loc.imageKey,
        })
        .returning();
      const locationId = required(row, loc.code).id;
      await tx.insert(s.exhibits).values(
        loc.exhibits.map((e, i) => ({
          locationId,
          sort: i + 1,
          titleRu: e.title.ru,
          titleKk: e.title.kk,
          textRu: e.text.ru,
          textKk: e.text.kk,
        })),
      );
    }

    await tx
      .insert(s.faqItems)
      .values(FAQ.map((f, i) => ({ sort: i + 1, qRu: f.q.ru, qKk: f.q.kk, aRu: f.a.ru, aKk: f.a.kk })));
    await tx.insert(s.rules).values(RULES.map((r, i) => ({ sort: i + 1, bodyRu: r.ru, bodyKk: r.kk })));
    await tx.insert(s.settings).values([
      { key: 'phone', value: SETTINGS.phone },
      { key: 'instagram', value: SETTINGS.instagram },
      { key: 'dgis_url', value: SETTINGS.dgisUrl },
      { key: 'hours_weekdays', value: SETTINGS.hoursWeekdays },
      { key: 'hours_weekend', value: SETTINGS.hoursWeekend },
      { key: 'closed_dates', value: '[]' },
      { key: 'last_entry_min', value: String(SETTINGS.lastEntryMin) },
      { key: 'whatsapp', value: SETTINGS.whatsapp },
      { key: 'legend_ru', value: SETTINGS.legend.ru },
      { key: 'legend_kk', value: SETTINGS.legend.kk },
    ]);
  });
  return true;
}
