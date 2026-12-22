import bcrypt from 'bcryptjs';
import { eq } from 'drizzle-orm';
import { resolve } from 'node:path';
import { z } from 'zod';
import { loadConfig } from '../config';
import { openDatabase } from './client';
import * as s from './schema';
import { BCRYPT_COST, seedIfEmpty } from './seed';

/** npm run create-admin -- "+77001234567" "пароль" "Имя" (или create-cashier) */
const parsed = z
  .tuple([z.enum(['admin', 'cashier']), z.string().regex(/^\+7\d{10}$/), z.string().min(8).max(72), z.string().min(2).max(40)])
  .safeParse(process.argv.slice(2));
if (!parsed.success) {
  console.error('Использование: npm run create-admin -- "+77001234567" "пароль (мин. 8 символов)" "Имя"');
  process.exit(1);
}
const [code, phone, password, name] = parsed.data;

const config = loadConfig();
const handle = await openDatabase(
  config.databaseUrl !== null ? { url: config.databaseUrl } : { dir: resolve(config.dataDir, 'pg') },
);
await seedIfEmpty(handle.db, { testAccounts: process.env.NODE_ENV !== 'production' });
const [role] = await handle.db.select().from(s.roles).where(eq(s.roles.code, code));
if (role === undefined) throw new Error('Роль не найдена');
const passwordHash = await bcrypt.hash(password, BCRYPT_COST);
const reset = { name, passwordHash, roleId: role.id, disabledAt: null, failedLogins: 0, lockedUntil: null };
await handle.db
  .insert(s.users)
  .values({ ...reset, phone, pdConsentAt: new Date() })
  .onConflictDoUpdate({ target: s.users.phone, set: reset });
await handle.close();
console.log(code === 'admin' ? 'Администратор сохранён.' : 'Кассир сохранён.');
