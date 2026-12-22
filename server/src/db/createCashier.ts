import bcrypt from 'bcryptjs';
import { eq } from 'drizzle-orm';
import { resolve } from 'node:path';
import { z } from 'zod';
import { loadConfig } from '../config';
import { openDatabase } from './client';
import * as s from './schema';
import { BCRYPT_COST, seedIfEmpty } from './seed';

/** npm run create-cashier -- "+77001234567" "пароль" "Имя" */
const parsed = z
  .tuple([z.string().regex(/^\+7\d{10}$/), z.string().min(8).max(72), z.string().min(2).max(40)])
  .safeParse(process.argv.slice(2));
if (!parsed.success) {
  console.error('Использование: npm run create-cashier -- "+77001234567" "пароль (мин. 8 символов)" "Имя"');
  process.exit(1);
}
const [phone, password, name] = parsed.data;

const config = loadConfig();
const handle = await openDatabase(
  config.databaseUrl !== null ? { url: config.databaseUrl } : { dir: resolve(config.dataDir, 'pg') },
);
await seedIfEmpty(handle.db, { testAccounts: process.env.NODE_ENV !== 'production' });
const [role] = await handle.db.select().from(s.roles).where(eq(s.roles.code, 'cashier'));
if (role === undefined) throw new Error('Роль кассира не найдена');
const passwordHash = await bcrypt.hash(password, BCRYPT_COST);
await handle.db
  .insert(s.users)
  .values({ name, phone, passwordHash, roleId: role.id, pdConsentAt: new Date() })
  .onConflictDoUpdate({ target: s.users.phone, set: { name, passwordHash, roleId: role.id } });
await handle.close();
console.log('Кассир сохранён.');
