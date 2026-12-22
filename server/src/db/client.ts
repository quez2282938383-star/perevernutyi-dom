import { resolve } from 'node:path';
import { mkdirSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { Pool } from 'pg';
import type { ExtractTablesWithRelations } from 'drizzle-orm';
import type { PgDatabase, PgQueryResultHKT, PgTransaction } from 'drizzle-orm/pg-core';
import { drizzle as drizzlePg } from 'drizzle-orm/node-postgres';
import { migrate as migratePg } from 'drizzle-orm/node-postgres/migrator';
import { drizzle as drizzleLite } from 'drizzle-orm/pglite';
import { migrate as migrateLite } from 'drizzle-orm/pglite/migrator';
import { SERVER_ROOT } from '../config';
import * as schema from './schema';

export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;
export type Tx = PgTransaction<PgQueryResultHKT, typeof schema, ExtractTablesWithRelations<typeof schema>>;

export interface DbHandle {
  db: Db;
  kind: 'postgres' | 'pglite';
  close: () => Promise<void>;
  /** Снимок встроенной базы. У настоящего PostgreSQL копии делает pg_dump. */
  dump: (() => Promise<Blob>) | null;
}

const migrationsFolder = resolve(SERVER_ROOT, 'drizzle');

/** `memory` используется в тестах. */
export async function openDatabase(
  source: { url: string } | { dir: string } | { memory: true },
): Promise<DbHandle> {
  if ('url' in source) {
    const pool = new Pool({ connectionString: source.url });
    const db = drizzlePg(pool, { schema });
    await migratePg(db, { migrationsFolder });
    return { db, kind: 'postgres', close: () => pool.end(), dump: null };
  }
  let client: PGlite;
  if ('memory' in source) {
    client = new PGlite();
  } else {
    mkdirSync(source.dir, { recursive: true });
    client = new PGlite(source.dir);
  }
  const db = drizzleLite(client, { schema });
  await migrateLite(db, { migrationsFolder });
  return { db, kind: 'pglite', close: () => client.close(), dump: () => client.dumpDataDir('gzip') };
}
