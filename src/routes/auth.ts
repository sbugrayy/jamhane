import { Router } from 'express';
import { q, tx } from '../db/index.js';
import { html, csrfField, field } from '../lib/html.js';
import { ah, page, createSession, destroySession, flash, revokeAllSessions, requireLogin } from '../lib/http.js';
import { audit, hashPassword, passwordPolicy, randomToken, rateLimitBlocked, rateLimitHit, rateLimitReset, sha256, verifyPassword } from '../lib/security.js';
import { enqueueMail, TEMPLATES } from '../lib/mail.js';
import { config } from '../config.js';
import { badRequest } from '../lib/errors.js';

export const auth = Router();

const safeNext = (n: unknown) => (typeof n === 'string' && /^\/(?!\/)[\w\-/?=&%.]*$/.test(n) ? n : '/panel');

auth.get('/giris', (req, res) => {
  page(req, res, 'Giriş', html`<section class="auth-card panel">
    <h1>Kaldığın yerden devam et</h1>
    <p class="muted">Kampa kabul edildiysen hesabın otomatik açıldı. Aktivasyon e-postandaki bağlantıyla parolanı belirle.</p>
    <form method="post" action="/giris" class="stack">
      ${csrfField(req.csrf)}<input type="hidden" name="next" value="${safeNext(req.query.next)}">
      ${field('E-posta', 'email', { type: 'email', required: true, attrs: 'autocomplete="username"' })}
      ${field('Parola', 'password', { type: 'password', required: true, attrs: 'autocomplete="current-password"' })}
      <button class="btn">Giriş yap</button>
    </form>
    <p><a href="/sifre-sifirla">Parolamı unuttum</a></p>
    <details class="demo"><summary>Demo hesapları</summary>
      <p class="muted">Tüm demo hesaplarının parolası: <code>Jamhane2026!</code></p>
      <ul class="demo-list">
        <li><code>admin@jamhane.test</code> sistem yöneticisi</li>
        <li><code>organizator@jamhane.test</code> organizatör</li>
        <li><code>egitmen@jamhane.test</code> eğitmen</li>
        <li><code>yardimci@jamhane.test</code> yardımcı eğitmen</li>
        <li><code>juri@jamhane.test</code> jüri</li>
        <li><code>p5@ogr.balikesir.edu.tr</code> katılımcı (2026 jam takımında)</li>
        <li><code>p11@ogr.balikesir.edu.tr</code> başvuru sahibi (2027)</li>
      </ul></details>
  </section>`);
});

auth.post('/giris', ah(async (req, res) => {
  const email = String(req.body.email ?? '').trim().toLowerCase().slice(0, 200);
  const pw = String(req.body.password ?? '').slice(0, 200);
  const keyIp = 'ip:' + req.ip, keyAcc = 'acc:' + email;
  // Hız sınırı: IP başına 20, hesap başına 5 başarısız deneme / 15 dk
  if (rateLimitBlocked(keyIp, 20, 900) || rateLimitBlocked(keyAcc, 5, 900)) {
    flash(res, 'err', 'Çok fazla başarısız deneme. 15 dakika sonra tekrar deneyin.');
    return res.redirect('/giris');
  }
  const u = q.get('SELECT * FROM users WHERE email = ?', email);
  const ok = await verifyPassword(pw, u?.password_hash);
  if (!ok || !u || !u.is_active) {
    rateLimitHit(keyIp, 20, 900); rateLimitHit(keyAcc, 5, 900);
    audit(u?.id ?? null, 'auth.fail', 'user', u?.id ?? null, undefined, req.ip);
    flash(res, 'err', 'E-posta veya parola hatalı.'); // hangi alanın yanlış olduğu söylenmez
    return res.redirect('/giris');
  }
  rateLimitReset(keyAcc);
  createSession(res, u.id);
  audit(u.id, 'auth.login', 'user', u.id, undefined, req.ip);
  res.redirect(u.must_change_pw ? '/sifre-degistir' : safeNext(req.body.next));
}));

auth.post('/cikis', (req, res) => { destroySession(req, res); res.redirect('/'); });

auth.get('/sifre-degistir', requireLogin, (req, res) => {
  page(req, res, 'Parola değiştir', html`<section class="auth-card panel">
    <h1>${req.user!.must_change_pw ? 'Önce yeni parolanı belirle' : 'Parola değiştir'}</h1>
    ${req.user!.must_change_pw ? html`<p class="muted">Geçici parolayla giriş yaptın. Devam etmek için kendi parolanı oluştur; geçici parola bir daha çalışmayacak.</p>` : ''}
    <form method="post" action="/sifre-degistir" class="stack">${csrfField(req.csrf)}
      ${field('Mevcut parola', 'current', { type: 'password', required: true, attrs: 'autocomplete="current-password"' })}
      ${field('Yeni parola', 'password', { type: 'password', required: true, hint: 'En az 10 karakter; harf ve rakam içermeli.', attrs: 'autocomplete="new-password" minlength="10"' })}
      <button class="btn">Parolayı kaydet</button></form></section>`);
});
auth.post('/sifre-degistir', requireLogin, ah(async (req, res) => {
  const u = q.get('SELECT password_hash FROM users WHERE id = ?', req.user!.id)!;
  if (!(await verifyPassword(String(req.body.current ?? ''), u.password_hash))) throw badRequest('Mevcut parola hatalı.');
  const pw = String(req.body.password ?? '');
  const err = passwordPolicy(pw);
  if (err) throw badRequest(err);
  q.run('UPDATE users SET password_hash = ?, must_change_pw = 0 WHERE id = ?', await hashPassword(pw), req.user!.id);
  revokeAllSessions(req.user!.id, req.sid);
  audit(req.user!.id, 'auth.change_password', 'user', req.user!.id);
  flash(res, 'ok', 'Parolan güncellendi. Diğer cihazlardaki oturumlar kapatıldı.');
  res.redirect('/panel');
}));

/* Tek kullanımlık, süreli aktivasyon / sıfırlama bağlantısı */
function consumeToken(token: string, purposes: string[]) {
  return tx(() => {
    const t = q.get(`SELECT * FROM auth_tokens WHERE token_hash = ? AND expires_at > datetime('now') AND used_at IS NULL`, sha256(token));
    if (!t || !purposes.includes(t.purpose)) return null;
    return t;
  });
}
const tokenForm = (req: any, title: string, action: string) => html`<section class="auth-card panel"><h1>${title}</h1>
  <form method="post" action="${action}" class="stack">${csrfField(req.csrf)}
  ${field('Yeni parola', 'password', { type: 'password', required: true, hint: 'En az 10 karakter; harf ve rakam içermeli.', attrs: 'autocomplete="new-password" minlength="10"' })}
  <button class="btn">Parolamı belirle</button></form></section>`;

for (const [path, purposes, title] of [['/aktivasyon/:token', ['activate'], 'Hesabını etkinleştir'], ['/sifre-sifirla/:token', ['reset'], 'Yeni parola belirle']] as const) {
  auth.get(path, (req, res) => {
    if (!consumeToken(req.params.token, [...purposes])) return page(req, res, 'Bağlantı geçersiz', html`<section class="auth-card panel"><h1>Bu bağlantı artık geçerli değil</h1><p>Bağlantı kullanılmış ya da süresi dolmuş olabilir. <a href="/sifre-sifirla">Yeni bağlantı iste</a>.</p></section>`, { status: 410 });
    page(req, res, title, tokenForm(req, title, req.originalUrl));
  });
  auth.post(path, ah(async (req, res) => {
    const pw = String(req.body.password ?? '');
    const err = passwordPolicy(pw);
    if (err) throw badRequest(err);
    const hash = await hashPassword(pw);
    const userId = tx(() => {
      const t = consumeToken(req.params.token, [...purposes]);
      if (!t) throw badRequest('Bağlantı geçersiz veya süresi dolmuş.');
      // Belirteç atomik olarak tüketilir: aynı bağlantı ikinci kez kullanılamaz.
      const r = q.run(`UPDATE auth_tokens SET used_at = datetime('now') WHERE id = ? AND used_at IS NULL`, t.id);
      if (!r.changes) throw badRequest('Bağlantı zaten kullanıldı.');
      q.run('UPDATE users SET password_hash = ?, must_change_pw = 0, is_active = 1 WHERE id = ?', hash, t.user_id);
      q.run(`UPDATE auth_tokens SET used_at = datetime('now') WHERE user_id = ? AND purpose = ? AND used_at IS NULL`, t.user_id, t.purpose);
      return t.user_id as number;
    });
    revokeAllSessions(userId);
    audit(userId, 'auth.token_password', 'user', userId);
    createSession(res, userId);
    flash(res, 'ok', 'Parolan belirlendi, hoş geldin!');
    res.redirect('/panel');
  }));
}

auth.get('/sifre-sifirla', (req, res) => {
  page(req, res, 'Parola sıfırla', html`<section class="auth-card panel"><h1>Parolanı sıfırla</h1>
    <p class="muted">Kayıtlı e-postana 30 dakika geçerli tek kullanımlık bir bağlantı göndereceğiz.</p>
    <form method="post" action="/sifre-sifirla" class="stack">${csrfField(req.csrf)}
    ${field('E-posta', 'email', { type: 'email', required: true })}<button class="btn">Bağlantı gönder</button></form></section>`);
});
auth.post('/sifre-sifirla', (req, res) => {
  const email = String(req.body.email ?? '').trim().toLowerCase();
  if (!rateLimitHit('reset:' + req.ip, 5, 900)) {
    const u = q.get('SELECT id FROM users WHERE email = ? AND is_active = 1', email);
    if (u) {
      const tok = randomToken();
      q.run(`INSERT INTO auth_tokens(user_id, purpose, token_hash, expires_at) VALUES (?, 'reset', ?, datetime('now','+30 minutes'))`, u.id, sha256(tok));
      const [s, b] = TEMPLATES.reset(`${config.baseUrl}/sifre-sifirla/${tok}`);
      enqueueMail(email, s, b);
    }
  }
  // Hesabın var olup olmadığı sızdırılmaz
  flash(res, 'info', 'Bu e-posta kayıtlıysa sıfırlama bağlantısı gönderildi.');
  res.redirect('/giris');
});
