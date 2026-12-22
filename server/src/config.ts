import { fileURLToPath } from 'node:url';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { config as loadEnv } from 'dotenv';
import { z } from 'zod';
import type { LegalDetails } from './legal/privacyText';

export const SERVER_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));

export interface AppConfig {
  port: number;
  databaseUrl: string | null;
  dataDir: string;
  uploadsDir: string;
  /** Копии базы лежат вне папки проекта, чтобы пережить её удаление. */
  backupDir: string;
  jwtSecret: string;
  jwtRefreshSecret: string;
  qrSecret: string;
  /** desk: деньги берут на кассе. live: онлайн-оплата через банк. */
  paymentMode: 'desk' | 'live';
  /** За обратным прокси (Caddy/nginx): IP и https берутся из X-Forwarded-*. */
  trustProxy: boolean;
  /** Реквизиты оператора для страницы политики конфиденциальности. */
  legal: LegalDetails;
}

const optional = z
  .string()
  .optional()
  .transform((v) => (v === undefined || v.trim() === '' ? undefined : v.trim()));

const envSchema = z.object({
  PORT: z.coerce.number().int().positive().default(4000),
  DATABASE_URL: optional,
  JWT_SECRET: optional,
  JWT_REFRESH_SECRET: optional,
  QR_SECRET: optional,
  // demo — прежнее название режима: такие .env остались от старых версий.
  PAYMENT_MODE: z
    .enum(['desk', 'demo', 'live'])
    .default('desk')
    .transform((mode) => (mode === 'demo' ? 'desk' : mode)),
  BACKUP_DIR: optional,
  UPLOADS_DIR: optional,
  NODE_ENV: optional,
  TRUST_PROXY: optional,
  LEGAL_OPERATOR: optional,
  LEGAL_BIN: optional,
  LEGAL_ADDRESS: optional,
  LEGAL_EMAIL: optional,
  LEGAL_EFFECTIVE_DATE: optional,
});

/** Пока реквизиты не заданы, на странице видна заметная пометка — её нельзя пропустить. */
const MISSING = '[не указано — заполните в server/.env]';

const secretsSchema = z.object({ jwt: z.string(), refresh: z.string(), qr: z.string() });

/** Секреты для локального запуска: генерируются один раз и лежат в server/.data. */
function localSecrets(dataDir: string): z.infer<typeof secretsSchema> {
  const file = resolve(dataDir, 'secrets.json');
  if (existsSync(file)) return secretsSchema.parse(JSON.parse(readFileSync(file, 'utf8')));
  const make = () => randomBytes(48).toString('base64url');
  const secrets = { jwt: make(), refresh: make(), qr: make() };
  mkdirSync(dataDir, { recursive: true });
  writeFileSync(file, JSON.stringify(secrets, null, 2), { mode: 0o600 });
  return secrets;
}

export function loadConfig(): AppConfig {
  loadEnv({ path: resolve(SERVER_ROOT, '.env'), quiet: true });
  const env = envSchema.parse(process.env);
  const dataDir = resolve(SERVER_ROOT, '.data');
  const complete = env.JWT_SECRET && env.JWT_REFRESH_SECRET && env.QR_SECRET;
  if (!complete && env.NODE_ENV === 'production') {
    throw new Error('Задайте JWT_SECRET, JWT_REFRESH_SECRET и QR_SECRET в server/.env');
  }
  const local = complete ? null : localSecrets(dataDir);
  return {
    port: env.PORT,
    databaseUrl: env.DATABASE_URL ?? null,
    dataDir,
    uploadsDir: resolve(SERVER_ROOT, env.UPLOADS_DIR ?? 'uploads'),
    backupDir: env.BACKUP_DIR ?? join(homedir(), 'perevernutyi-dom-backups'),
    jwtSecret: env.JWT_SECRET ?? local?.jwt ?? '',
    jwtRefreshSecret: env.JWT_REFRESH_SECRET ?? local?.refresh ?? '',
    qrSecret: env.QR_SECRET ?? local?.qr ?? '',
    paymentMode: env.PAYMENT_MODE,
    trustProxy: env.TRUST_PROXY === '1' || env.TRUST_PROXY === 'true',
    legal: {
      operator: env.LEGAL_OPERATOR ?? MISSING,
      bin: env.LEGAL_BIN ?? MISSING,
      address: env.LEGAL_ADDRESS ?? MISSING,
      email: env.LEGAL_EMAIL ?? MISSING,
      effectiveDate: env.LEGAL_EFFECTIVE_DATE ?? MISSING,
    },
  };
}
