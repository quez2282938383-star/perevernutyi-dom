import { createHash } from 'node:crypto';
import { asc, eq } from 'drizzle-orm';
import { SETTINGS } from '../../../shared/content';
import { TARIFF_CODES, type Localized, type SyncContent, type Tariff } from '../../../shared/types';
import type { Schedule } from '../../../shared/dates';
import type { Db, Tx } from '../db/client';
import { readConfig } from './appConfig';
import * as s from '../db/schema';

const pair = (ru: string, kk: string): Localized => ({ ru, kk });
const optionalPair = (ru: string | null, kk: string | null): Localized | null =>
  ru === null ? null : { ru, kk: kk ?? ru };

export async function loadTariffs(db: Db | Tx): Promise<{ tariffs: Tariff[]; ids: Map<string, number> }> {
  const rows = await db
    .select({ t: s.tariffs, group: s.tariffGroups.code, attraction: s.attractions.code })
    .from(s.tariffs)
    .innerJoin(s.tariffGroups, eq(s.tariffs.groupId, s.tariffGroups.id))
    .leftJoin(s.attractions, eq(s.tariffs.attractionId, s.attractions.id))
    .where(eq(s.tariffs.isActive, true))
    .orderBy(asc(s.tariffs.sort));

  const ids = new Map<string, number>();
  const tariffs: Tariff[] = [];
  for (const { t, group, attraction } of rows) {
    const code = TARIFF_CODES.find((c) => c === t.code);
    if (code === undefined) continue;
    ids.set(code, t.id);
    tariffs.push({
      code,
      group: group === 'PHOTO' ? 'PHOTO' : 'TICKETS',
      attraction: attraction === 'HOUSE' || attraction === 'TUNNEL' ? attraction : null,
      title: pair(t.titleRu, t.titleKk),
      subtitle: optionalPair(t.subtitleRu, t.subtitleKk),
      ticketTitle: pair(t.ticketTitleRu, t.ticketTitleKk),
      price: t.priceKzt,
      priceSuffix: optionalPair(t.priceSuffixRu, t.priceSuffixKk),
      minQty: t.minQty,
      freeCompanion: t.freeCompanion,
      requiresDocument: t.requiresDocument,
      requiresHouse: t.requiresHouse,
      badge: optionalPair(t.badgeRu, t.badgeKk),
      sort: t.sort,
    });
  }
  return { tariffs, ids };
}

/** Расписание для проверки даты визита. */
export async function loadSchedule(db: Db): Promise<Schedule> {
  return (await loadContent(db)).content.settings;
}

export async function loadContent(db: Db): Promise<{ version: string; content: SyncContent }> {
  const { tariffs } = await loadTariffs(db);
  const locationRows = await db.select().from(s.locations).orderBy(asc(s.locations.sort));
  const exhibitRows = await db.select().from(s.exhibits).orderBy(asc(s.exhibits.sort));
  const faqRows = await db.select().from(s.faqItems).orderBy(asc(s.faqItems.sort));
  const ruleRows = await db.select().from(s.rules).orderBy(asc(s.rules.sort));
  const values = new Map((await db.select().from(s.settings)).map((r) => [r.key, r.value]));

  const content: SyncContent = {
    tariffs,
    locations: locationRows.map((r) => ({
      code: r.code,
      sort: r.sort,
      title: pair(r.titleRu, r.titleKk),
      short: pair(r.shortRu, r.shortKk),
      desc: pair(r.descRu, r.descKk),
      imageKey: r.imageKey,
      exhibits: exhibitRows
        .filter((e) => e.locationId === r.id)
        .map((e) => ({ title: pair(e.titleRu, e.titleKk), text: pair(e.textRu, e.textKk) })),
    })),
    faq: faqRows.map((r) => ({ q: pair(r.qRu, r.qKk), a: pair(r.aRu, r.aKk) })),
    rules: ruleRows.map((r) => pair(r.bodyRu, r.bodyKk)),
    settings: {
      phone: values.get('phone') ?? SETTINGS.phone,
      instagram: values.get('instagram') ?? SETTINGS.instagram,
      dgisUrl: values.get('dgis_url') ?? SETTINGS.dgisUrl,
      hoursWeekdays: values.get('hours_weekdays') ?? SETTINGS.hoursWeekdays,
      hoursWeekend: values.get('hours_weekend') ?? SETTINGS.hoursWeekend,
      closedDates: JSON.parse(values.get('closed_dates') ?? '[]') as string[],
      lastEntryMin: Number(values.get('last_entry_min') ?? SETTINGS.lastEntryMin),
      whatsapp: values.get('whatsapp') ?? SETTINGS.whatsapp,
      telegramBot: await readConfig(db, 'telegram_bot'),
      legend: pair(values.get('legend_ru') ?? SETTINGS.legend.ru, values.get('legend_kk') ?? SETTINGS.legend.kk),
    },
  };
  const version = createHash('sha256').update(JSON.stringify(content)).digest('hex').slice(0, 16);
  return { version, content };
}
