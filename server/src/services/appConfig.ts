import { eq } from 'drizzle-orm';
import type { Db } from '../db/client';
import { appConfig } from '../db/schema';

export type ConfigKey =
  | 'telegram_token'
  | 'telegram_bot'
  /** Разовый код в ссылке, по которой администратор подключает свой чат. */
  | 'telegram_link'
  /** Чаты администраторов: JSON-массив { id, name }. */
  | 'telegram_chats';

export async function readConfig(db: Db, key: ConfigKey): Promise<string | null> {
  const [row] = await db.select().from(appConfig).where(eq(appConfig.key, key));
  return row?.value ?? null;
}

export async function writeConfig(db: Db, key: ConfigKey, value: string | null): Promise<void> {
  if (value === null) await db.delete(appConfig).where(eq(appConfig.key, key));
  else await db.insert(appConfig).values({ key, value }).onConflictDoUpdate({ target: appConfig.key, set: { value } });
}
