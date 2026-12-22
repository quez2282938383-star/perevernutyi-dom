import { existsSync, renameSync } from 'node:fs';
import { copyFile, readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { loadConfig } from '../config';
import { BackupService } from '../services/backup';

/** npm run restore — последняя копия; npm run restore -- pd-2027-01-15_03-00 — выбранная. */
const config = loadConfig();
if (config.databaseUrl !== null) {
  console.error('Эта команда — для встроенной базы. Для PostgreSQL смотрите deploy/DEPLOY.md.');
  process.exit(1);
}
const names = await new BackupService(config.backupDir, async () => new Blob(), []).list();
const name = process.argv[2] ?? names.at(-1);
if (name === undefined || !names.includes(name)) {
  console.error(names.length === 0 ? `Копий нет в папке ${config.backupDir}` : `Нет такой копии. Есть:\n${names.join('\n')}`);
  process.exit(1);
}
const source = join(config.backupDir, name);
const dir = resolve(config.dataDir, 'pg');
// Текущая база не удаляется: вдруг копия окажется не той.
if (existsSync(dir)) renameSync(dir, `${dir}-before-restore-${Date.now()}`);
const db = new PGlite({ dataDir: dir, loadDataDir: new Blob([await readFile(join(source, 'db.tar.gz'))], { type: 'application/gzip' }) });
await db.waitReady;
await db.close();
const secrets = join(source, 'secrets.json');
if (existsSync(secrets)) await copyFile(secrets, resolve(config.dataDir, 'secrets.json'));
console.log(`База восстановлена из копии ${name}. Запустите сервер: npm run server`);
process.exit(0);
