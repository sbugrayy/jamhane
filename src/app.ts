import express, { type ErrorRequestHandler } from 'express';
import multer from 'multer';
import { join } from 'node:path';
import { config, isHttps, isProd, isTest } from './config.js';
import { q } from './db/index.js';
import { html, empty } from './lib/html.js';
import { AppError, notFound } from './lib/errors.js';
import { sessionMiddleware, csrfUnlessMultipart, page, eventRoles, flash } from './lib/http.js';
import { apiRateLimit } from './lib/security.js';
import { readStored, DIRS } from './lib/files.js';
import { auth } from './routes/auth.js';
import { pub } from './routes/public.js';
import { member } from './routes/member.js';
import { org } from './routes/org.js';
import { admin } from './routes/admin.js';

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', isProd ? 1 : false);

  // Güvenlik başlıkları (OWASP Secure Headers)
  app.use((_req, res, next) => {
    res.setHeader('Content-Security-Policy', [
      "default-src 'self'", "script-src 'self'", "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com", "font-src https://fonts.gstatic.com",
      "img-src 'self' data:", `frame-src ${config.gamesOrigin}`, "object-src 'none'", "base-uri 'none'", "form-action 'self'", "frame-ancestors 'none'",
    ].join('; '));
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    if (isHttps) res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    next();
  });
  if (isHttps) app.use((req, res, next) => (req.secure || req.path === '/saglik' ? next() : res.redirect(301, config.baseUrl + req.originalUrl)));

  app.use('/static', express.static(join(config.root, 'public'), { maxAge: isProd ? '7d' : 0, index: false }));
  if (!isTest) app.use(apiRateLimit(600));
  app.use(express.urlencoded({ extended: false, limit: '200kb', parameterLimit: 200 }));
  app.use(sessionMiddleware);
  app.use(csrfUnlessMultipart);

  // Medya: görünürlük kontrolü (herkese açık / yalnızca etkinlik ekibi / moderasyonla gizlenmiş)
  app.get('/medya/:file', (req, res) => {
    const p = q.get('SELECT event_id, visibility, hidden FROM media_posts WHERE file = ?', req.params.file);
    if (!p) throw notFound();
    const roles = eventRoles(req.user?.id, p.event_id);
    const member = roles.size > 0 || !!req.user?.is_admin;
    if ((p.hidden && !roles.has('organizer') && !req.user?.is_admin) || (p.visibility !== 'public' && !member)) throw notFound();
    res.type(req.params.file.split('.').pop()!).setHeader('Cache-Control', p.visibility === 'public' ? 'public, max-age=86400' : 'private, max-age=3600');
    res.send(readStored('public', req.params.file));
  });

  app.get('/robots.txt', (_req, res) => {
    res.type('text/plain').send(['User-agent: *', 'Disallow: /org/', 'Disallow: /panel', 'Disallow: /yonetim', 'Disallow: /takim/', 'Disallow: /juri/', 'Disallow: /dosya/', 'Allow: /', ''].join('\n'));
  });
  app.get('/saglik', (_req, res) => { q.get('SELECT 1'); res.json({ ok: true }); });

  app.use(auth);
  app.use(pub);
  app.use(admin);
  app.use(org);
  app.use(member);

  app.use((req, res) => page(req, res, 'Bulunamadı', html`<section class="narrow center-card">${empty('Aradığın sayfa yok ya da erişimin bulunmuyor.', '404')}<a class="btn" href="/">Ana sayfaya dön</a></section>`, { status: 404 }));

  // Merkezi hata yönetimi: kullanıcıya güvenli mesaj, loglara ayrıntı (gizli bilgi yok)
  const onError: ErrorRequestHandler = (err, req, res, _next) => {
    let status = 500, msg = 'Beklenmeyen bir hata oluştu. Lütfen tekrar deneyin.';
    if (err instanceof AppError) { status = err.status; msg = err.message; }
    else if (err instanceof multer.MulterError) { status = err.code === 'LIMIT_FILE_SIZE' ? 413 : 400; msg = err.code === 'LIMIT_FILE_SIZE' ? 'Dosya boyutu sınırı aşıldı.' : 'Dosya yüklenemedi.'; }
    else if (/SQLITE_CONSTRAINT|UNIQUE constraint/.test(String(err?.message))) { status = 409; msg = 'Bu kayıt zaten mevcut.'; }
    else if (/submitted review is locked/.test(String(err?.message))) { status = 409; msg = 'Onaylanmış değerlendirme değiştirilemez.'; }
    else if (!isTest) console.error(`[${new Date().toISOString()}] ${req.method} ${req.path}`, err?.stack ?? err);
    // Form hatalarında kullanıcıyı geldiği sayfaya, mesajla geri gönder
    const ref = req.get('referer');
    if (req.method === 'POST' && status < 500 && ref && ref.startsWith(config.baseUrl) && !req.is('multipart/form-data')) {
      flash(res, 'err', msg);
      return res.redirect(303, ref);
    }
    if (res.headersSent) return;
    page(req, res, 'Hata', html`<section class="narrow center-card panel"><p class="err-code pix">${status}</p><h1>${msg}</h1><p><a href="/" data-back>Geri dön</a> veya <a href="/">ana sayfaya git</a>.</p></section>`, { status });
  };
  app.use(onError);
  return app;
}

/** HTML5 oyun sunucusu: ayrı origin, çerez yok, sıkı CSP; ana uygulamaya ve oturuma erişemez. */
export function createGamesApp() {
  const g = express();
  g.disable('x-powered-by');
  g.use((_req, res, next) => {
    res.setHeader('Content-Security-Policy', `default-src 'self' 'unsafe-inline' 'unsafe-eval' blob: data:; connect-src 'self'; frame-ancestors ${config.baseUrl}; form-action 'none'`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    next();
  });
  g.use(express.static(DIRS.games, { index: false, dotfiles: 'deny', fallthrough: false }));
  return g;
}
