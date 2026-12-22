import { networkInterfaces } from 'node:os';
import { resolve } from 'node:path';
import { eq } from 'drizzle-orm';
import { buildApp } from './app';
import { SERVER_ROOT, loadConfig } from './config';
import { openDatabase } from './db/client';
import { roles, users } from './db/schema';
import { TEST_ACCOUNTS, seedIfEmpty } from './db/seed';
import { BackupService } from './services/backup';
import { purgeExpired } from './services/privacy';
import { UploadStore } from './services/uploads';
import { displayPhone } from '../../shared/format';

const config = loadConfig();
const isProduction = process.env.NODE_ENV === 'production';
const handle = await openDatabase(
  config.databaseUrl !== null ? { url: config.databaseUrl } : { dir: resolve(config.dataDir, 'pg') },
);
await seedIfEmpty(handle.db, { testAccounts: !isProduction });

const backups =
  handle.dump === null
    ? null
    : new BackupService(config.backupDir, handle.dump, [resolve(config.dataDir, 'secrets.json'), resolve(SERVER_ROOT, '.env')]);
const app = await buildApp({ db: handle.db, config, logger: isProduction, backups });

const backup = () =>
  backups?.createIfDue().catch((error: unknown) => console.error('Копия базы не создана', error)) ?? Promise.resolve();
await backup();
const backupTimer = setInterval(() => void backup(), 60 * 60 * 1000);
backupTimer.unref();

// Плановая очистка: фото льготных документов (30 дней после визита) и старые сообщения об ошибках.
const uploads = new UploadStore(config.uploadsDir);
const purge = () =>
  purgeExpired(handle.db, uploads).then(
    ({ documents, reports }) => {
      if (documents + reports > 0) console.log(`Очистка: удалено фото документов — ${documents}, сообщений — ${reports}`);
    },
    (error: unknown) => console.error('Очистка не удалась', error),
  );
await purge();
const purgeTimer = setInterval(() => void purge(), 6 * 60 * 60 * 1000);
purgeTimer.unref();
await app.listen({ host: '0.0.0.0', port: config.port });

const addresses = Object.values(networkInterfaces())
  .flatMap((list) => list ?? [])
  .filter((a) => a.family === 'IPv4' && !a.internal)
  .map((a) => `http://${a.address}:${config.port}/api/v1`);

console.log(`\nСервер «Перевёрнутый дом» запущен (${handle.kind === 'pglite' ? 'встроенный PostgreSQL' : 'PostgreSQL'})`);
console.log(`  Локально:  http://localhost:${config.port}/api/v1`);
for (const address of addresses) console.log(`  В сети:    ${address}`);
const admins = await handle.db
  .select({ id: users.id })
  .from(users)
  .innerJoin(roles, eq(users.roleId, roles.id))
  .where(eq(roles.code, 'admin'));
console.log(`  Админ-панель: http://localhost:${config.port}/admin`);
if (backups !== null) console.log(`  Копии базы: ${config.backupDir}`);
if (admins.length === 0) {
  console.log('\n  Администратора ещё нет. Остановите сервер (Ctrl+C) и выполните в папке проекта:');
  console.log('  npm --prefix server run create-admin -- "+77001234567" "ваш-пароль" "Ваше имя"');
}
if (!isProduction) {
  console.log('\nТестовые аккаунты:');
  for (const a of TEST_ACCOUNTS) console.log(`  ${a.name}: ${displayPhone(a.phone)} / ${a.password}`);
}
console.log('');

const shutdown = async () => {
  clearInterval(purgeTimer);
  clearInterval(backupTimer);
  await app.close();
  await handle.close();
  process.exit(0);
};
process.once('SIGINT', () => void shutdown());
process.once('SIGTERM', () => void shutdown());
