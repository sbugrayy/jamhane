import { randomBytes } from 'node:crypto';
import { join } from 'node:path';

const env = process.env;
const root = join(import.meta.dirname, '..');
export const isProd = env.NODE_ENV === 'production';
export const isTest = env.NODE_ENV === 'test';

if (isProd && !env.APP_SECRET) throw new Error('APP_SECRET ortam değişkeni üretimde zorunludur');

export const config = {
  port: Number(env.PORT ?? 4000),
  // HTML5 oyunlar ayrı origin'den sunulur: oturum çerezine ve ana uygulamaya erişemezler.
  gamesPort: Number(env.GAMES_PORT ?? 4001),
  gamesOrigin: env.GAMES_ORIGIN ?? `http://127.0.0.1:${env.GAMES_PORT ?? 4001}`,
  baseUrl: env.BASE_URL ?? `http://localhost:${env.PORT ?? 4000}`,
  secret: env.APP_SECRET ?? randomBytes(32).toString('hex'),
  dbPath: env.DB_PATH ?? join(root, 'data', isTest ? `test-${process.pid}.db` : 'jamhane.db'),
  uploadDir: env.UPLOAD_DIR ?? join(root, 'storage'),
  allowedEmailDomains: (env.ALLOWED_EMAIL_DOMAINS ?? 'ogr.balikesir.edu.tr').split(',').map((s) => s.trim().toLowerCase()),
  sessionHours: 12,
  maxTranscriptBytes: 10 * 1024 * 1024,
  mailMode: (env.MAIL_MODE ?? 'console') as 'console' | 'fail' | 'file',
  githubToken: env.GITHUB_TOKEN,
  root,
};

/**
 * HTTPS'e bağlı davranışlar (Secure/__Host- çerez, HSTS, https yönlendirmesi) BASE_URL'den türetilir.
 * Böylece TLS'i önündeki ters vekil (Caddy) sonlandıran üretim kurulumu güvenli çalışır,
 * TLS'siz bir iç ağ kurulumunda ise giriş yapılamaz hale gelmez.
 */
export const isHttps = config.baseUrl.startsWith('https://');
