import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';

const PREFIX = 'PD1';
const payloadSchema = z.object({ t: z.uuid(), c: z.string().regex(/^\d{6}$/), d: z.iso.date() });

export type QrPayload = z.infer<typeof payloadSchema>;

const sign = (payload: string, secret: string) => createHmac('sha256', secret).update(payload).digest();

export function createQrToken(data: QrPayload, secret: string): string {
  const payload = Buffer.from(JSON.stringify(data)).toString('base64url');
  return `${PREFIX}.${payload}.${sign(payload, secret).toString('base64url')}`;
}

/** Возвращает содержимое билета или null, если подпись или формат не сходятся. */
export function verifyQrToken(token: string, secret: string): QrPayload | null {
  const [prefix, payload, signature, extra] = token.trim().split('.');
  if (prefix !== PREFIX || !payload || !signature || extra !== undefined) return null;
  const expected = sign(payload, secret);
  const actual = Buffer.from(signature, 'base64url');
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;
  try {
    const parsed = payloadSchema.safeParse(JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export function randomCode(): string {
  return String(randomInt(0, 1_000_000)).padStart(6, '0');
}
