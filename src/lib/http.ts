import type { Request, Response, NextFunction, RequestHandler } from 'express';
import { q } from '../db/index.js';
import { config, isHttps } from '../config.js';
import { hmac, randomToken, safeEqual, sha256 } from './security.js';
import { forbidden, AppError } from './errors.js';
import { layout, type Safe, type Theme } from './html.js';

export type Role = 'organizer' | 'trainer' | 'assistant' | 'jury' | 'participant';
export interface SessionUser { id: number; name: string; email: string; is_admin: number; must_change_pw: number }

declare global {
  namespace Express {
    interface Request { user?: SessionUser | null; sid?: string; csrf?: string; flashMsg?: { kind: string; msg: string } | null }
  }
}

export const SESSION_COOKIE = isHttps ? '__Host-jh' : 'jh';

export function parseCookies(h?: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of (h ?? '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

function setCookie(res: Response, name: string, val: string, maxAgeSec: number) {
  const parts = [`${name}=${encodeURIComponent(val)}`, 'Path=/', 'HttpOnly', 'SameSite=Lax', `Max-Age=${maxAgeSec}`];
  if (isHttps) parts.push('Secure');
  res.append('Set-Cookie', parts.join('; '));
}

export function createSession(res: Response, userId: number) {
  const token = randomToken();
  const expires = new Date(Date.now() + config.sessionHours * 3600_000).toISOString();
  q.run('INSERT INTO sessions(id, user_id, csrf, expires_at) VALUES (?,?,?,?)', sha256(token), userId, randomToken(24), expires);
  setCookie(res, SESSION_COOKIE, token, config.sessionHours * 3600);
}
export function destroySession(req: Request, res: Response) {
  if (req.sid) q.run('DELETE FROM sessions WHERE id = ?', req.sid);
  setCookie(res, SESSION_COOKIE, '', 0);
}
/** Parola değişince / hesap pasifleşince tüm oturumlar iptal edilir. */
export const revokeAllSessions = (userId: number, exceptSid?: string) =>
  q.run('DELETE FROM sessions WHERE user_id = ? AND id != ?', userId, exceptSid ?? '');

export const sessionMiddleware: RequestHandler = (req, res, next) => {
  const cookies = parseCookies(req.headers.cookie);
  req.user = null;
  const tok = cookies[SESSION_COOKIE];
  if (tok) {
    const sid = sha256(tok);
    const row = q.get(`SELECT s.id sid, s.csrf, s.expires_at, u.id, u.name, u.email, u.is_admin, u.must_change_pw, u.is_active
      FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.id = ?`, sid);
    if (row && row.is_active && new Date(row.expires_at) > new Date()) {
      req.sid = sid;
      req.csrf = row.csrf;
      req.user = { id: row.id, name: row.name, email: row.email, is_admin: row.is_admin, must_change_pw: row.must_change_pw };
    } else if (row) q.run('DELETE FROM sessions WHERE id = ?', sid);
  }
  // Oturumsuz ziyaretçiler için çift-gönderim (double submit) CSRF çerezi
  if (!req.csrf) {
    let anon = cookies['jh_csrf'];
    if (!anon || !/^[\w-]{20,64}$/.test(anon)) { anon = randomToken(24); setCookie(res, 'jh_csrf', anon, 86400); }
    req.csrf = anon;
  }
  // Flash mesajı: imzalı, tek kullanımlık çerez
  const f = cookies['jh_flash'];
  if (f) {
    const [payload, sig] = f.split('.');
    if (payload && sig && safeEqual(hmac(payload), sig)) {
      try { req.flashMsg = JSON.parse(Buffer.from(payload, 'base64url').toString()); } catch { /* yoksay */ }
    }
    setCookie(res, 'jh_flash', '', 0);
  }
  next();
};

export function flash(res: Response, kind: 'ok' | 'err' | 'info', msg: string) {
  const payload = Buffer.from(JSON.stringify({ kind, msg })).toString('base64url');
  setCookie(res, 'jh_flash', `${payload}.${hmac(payload)}`, 60);
}

/** Durum değiştiren her istek için CSRF doğrulaması (multipart rotalarda multer sonrası çağrılır). */
export const verifyCsrf: RequestHandler = (req, _res, next) => {
  const sent = String(req.body?._csrf ?? req.headers['x-csrf-token'] ?? '');
  if (!req.csrf || !sent || !safeEqual(sent, req.csrf)) return next(new AppError(403, 'Form süresi doldu veya geçersiz istek. Sayfayı yenileyip tekrar deneyin.'));
  next();
};
export const csrfUnlessMultipart: RequestHandler = (req, res, next) => {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  if (req.is('multipart/form-data')) return next(); // rota içinde ayrıca doğrulanır
  verifyCsrf(req, res, next);
};

export function requireLogin(req: Request, res: Response, next: NextFunction) {
  if (!req.user) return res.redirect('/giris?next=' + encodeURIComponent(req.originalUrl));
  if (req.user.must_change_pw && !req.path.startsWith('/sifre') && req.path !== '/cikis') return res.redirect('/sifre-degistir');
  next();
}
export function requireAdmin(req: Request, _res: Response, next: NextFunction) {
  if (!req.user?.is_admin) return next(forbidden());
  next();
}

export function eventRoles(userId: number | undefined, eventId: number): Set<Role> {
  if (!userId) return new Set();
  return new Set(q.all<{ role: Role }>('SELECT role FROM event_roles WHERE user_id = ? AND event_id = ?', userId, eventId).map((r) => r.role));
}
/** Sunucu tarafı etkinlik bazlı yetki kontrolü. Sistem yöneticisi organizatör yetkisine sahiptir. */
export function assertEventRole(req: Request, eventId: number, ...roles: Role[]): Set<Role> {
  const r = eventRoles(req.user?.id, eventId);
  if (req.user?.is_admin) r.add('organizer');
  if (!roles.some((x) => r.has(x))) throw forbidden();
  return r;
}

export function unreadCount(userId?: number) {
  return userId ? (q.get<{ n: number }>('SELECT COUNT(*) n FROM notifications WHERE user_id = ? AND read_at IS NULL', userId)?.n ?? 0) : 0;
}

export function page(req: Request, res: Response, title: string, body: Safe, opts: { theme?: Theme | null; status?: number; bodyClass?: string; description?: string } = {}) {
  res.status(opts.status ?? 200).type('html').send(layout({
    title, user: req.user, csrf: req.csrf, flash: req.flashMsg, theme: opts.theme, unread: unreadCount(req.user?.id), bodyClass: opts.bodyClass, description: opts.description,
  }, body));
}

/** async rota sarmalayıcı: hataları merkezi hata yöneticisine iletir. */
export const ah = (fn: (req: Request, res: Response, next: NextFunction) => unknown): RequestHandler =>
  (req, res, next) => { Promise.resolve(fn(req, res, next)).catch(next); };

export const intParam = (v: unknown) => {
  const n = Number(v);
  if (!Number.isInteger(n) || n <= 0) throw new AppError(404, 'Bulunamadı');
  return n;
};
