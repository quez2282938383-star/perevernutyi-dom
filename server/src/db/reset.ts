import { rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { sql } from 'drizzle-orm';
import { loadConfig } from '../config';
import { openDatabase } from './client';
import { seedIfEmpty } from './seed';

const config = loadConfig();
const dir = resolve(config.dataDir, 'pg');

if (config.databaseUrl !== null) {
  const current = await openDatabase({ url: config.databaseUrl });
  await current.db.execute(sql`DROP SCHEMA public CASCADE`);
  await current.db.execute(sql`CREATE SCHEMA public`);
  await current.db.execute(sql`DROP SCHEMA IF EXISTS drizzle CASCADE`);
  await current.close();
} else {
  rmSync(dir, { recursive: true, force: true });
}

const handle = await openDatabase(config.databaseUrl !== null ? { url: config.databaseUrl } : { dir });
await seedIfEmpty(handle.db, { testAccounts: process.env.NODE_ENV !== 'production' });
await handle.close();
console.log('База пересоздана и заполнена начальными данными.');
