import { createHash, createHmac, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { config } from '../config.js';
import { q } from '../db/index.js';

const scryptAsync = promisify(scrypt) as (pw: string, salt: Buffer, len: number, opts: object) => Promise<Buffer>;
const SCRYPT = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

/** Parola özeti: scrypt + rastgele tuz. Format: scrypt$N$salt$hash */
export async function hashPassword(pw: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await scryptAsync(pw, salt, 32, SCRYPT);
  return `scrypt$${SCRYPT.N}$${salt.toString('base64')}$${key.toString('base64')}`;
}

export async function verifyPassword(pw: string, stored: string | null | undefined): Promise<boolean> {
  // Kullanıcı yoksa da aynı maliyette hesap yapılır (kullanıcı adı keşfi zamanlama saldırısına karşı).
  const parts = (stored ?? 'scrypt$16384$AAAAAAAAAAAAAAAAAAAAAA==$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=').split('$');
  const key = await scryptAsync(pw, Buffer.from(parts[2], 'base64'), 32, SCRYPT);
  const ok = timingSafeEqual(key, Buffer.from(parts[3], 'base64'));
  return ok && !!stored;
}

export const randomToken = (bytes = 32) => randomBytes(bytes).toString('base64url');
export const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');
export const hmac = (s: string) => createHmac('sha256', config.secret).update(s).digest('base64url');

export function safeEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a), bb = Buffer.from(b);
  return ba.length === bb.length && timingSafeEqual(ba, bb);
}

export function passwordPolicy(pw: string): string | null {
  if (pw.length < 10) return 'Parola en az 10 karakter olmalı.';
  if (pw.length > 128) return 'Parola çok uzun.';
  if (!/[A-Za-zÇĞİÖŞÜçğıöşü]/.test(pw) || !/\d/.test(pw)) return 'Parola harf ve rakam içermeli.';
  return null;
}

/** Okunabilir geçici parola (karıştırılabilen 0/O, 1/l yok). */
export function tempPassword(): string {
  const a = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789';
  const b = randomBytes(14);
  let s = '';
  for (const x of b) s += a[x % a.length];
  return s.slice(0, 6) + '-' + s.slice(6, 12) + '7';
}

/** Kalıcı (DB) kayan pencereli hız sınırlayıcı: başarısız girişler için. */
export function rateLimitHit(key: string, max: number, windowSec: number): boolean {
  const now = Math.floor(Date.now() / 1000);
  const row = q.get<{ count: number; window_start: number }>('SELECT count, window_start FROM login_attempts WHERE key = ?', key);
  if (!row || now - row.window_start > windowSec) {
    q.run('INSERT INTO login_attempts(key, count, window_start) VALUES (?,1,?) ON CONFLICT(key) DO UPDATE SET count=1, window_start=excluded.window_start', key, now);
    return false;
  }
  q.run('UPDATE login_attempts SET count = count + 1 WHERE key = ?', key);
  return row.count + 1 > max;
}
export function rateLimitBlocked(key: string, max: number, windowSec: number): boolean {
  const now = Math.floor(Date.now() / 1000);
  const row = q.get<{ count: number; window_start: number }>('SELECT count, window_start FROM login_attempts WHERE key = ?', key);
  return !!row && now - row.window_start <= windowSec && row.count >= max;
}
export const rateLimitReset = (key: string) => q.run('DELETE FROM login_attempts WHERE key = ?', key);

/** Bellek içi API hız sınırı (IP başına). */
const buckets = new Map<string, { n: number; t: number }>();
export function apiRateLimit(max = 300, windowMs = 60_000) {
  return (req: any, res: any, next: any) => {
    const k = req.ip ?? 'x';
    const now = Date.now();
    const b = buckets.get(k);
    if (!b || now - b.t > windowMs) buckets.set(k, { n: 1, t: now });
    else if (++b.n > max) {
      res.setHeader('Retry-After', '60');
      return res.status(429).send('Çok fazla istek. Lütfen biraz bekleyin.');
    }
    next();
  };
}

export function audit(userId: number | null, action: string, entity: string, entityId: number | null, detail?: unknown, ip?: string) {
  q.run('INSERT INTO audit_log(user_id, action, entity, entity_id, detail, ip) VALUES (?,?,?,?,?,?)',
    userId, action, entity, entityId, detail === undefined ? null : JSON.stringify(detail), ip ?? null);
}
