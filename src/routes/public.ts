import { Router, type Request } from 'express';
import { q, tx, type Row } from '../db/index.js';
import { html, raw, csrfField, field, select, levelMap, countdown, fmtDate, para, safeUrl, empty, chip, money, type Theme } from '../lib/html.js';
import { asset } from '../lib/asset.js';
import { pikselKapak } from '../lib/kapak.js';
import { ah, page, flash, verifyCsrf, eventRoles, requireLogin } from '../lib/http.js';
import { memUpload, storeFile } from '../lib/files.js';
import { v } from '../lib/validate.js';
import { config } from '../config.js';
import { gamePlayer } from '../lib/player.js';
import { badRequest, conflict, notFound } from '../lib/errors.js';
import { enqueueMail, TEMPLATES } from '../lib/mail.js';
import { audit, randomToken, sha256 } from '../lib/security.js';
import { priorRejections } from '../services/selection.js';
import { revealedTheme, results, resultsPublic, castVote } from '../services/jam.js';
import { submitScore, topScores, type ScoreRow } from '../services/scores.js';

export const pub = Router();

export function loadEvent(slug: string, req: Request, themeId?: number): { ev: Row; theme: Theme } {
  const ev = q.get('SELECT * FROM events WHERE slug = ?', slug);
  if (!ev) throw notFound('Etkinlik bulunamadı.');
  const roles = eventRoles(req.user?.id, ev.id);
  // Taslak etkinlik yalnızca organizatöre "yayın ön izlemesi" olarak görünür.
  if (ev.status === 'draft' && !roles.has('organizer') && !req.user?.is_admin) throw notFound('Etkinlik bulunamadı.');
  const theme = q.get<Theme>('SELECT * FROM event_themes WHERE id = ?', themeId ?? ev.current_theme_id)!;
  return { ev, theme };
}

/* ---------- Ana sayfa ---------- */
pub.get('/', (req, res) => {
  const events = q.all(`SELECT e.*, t.primary_color, t.accent_color, t.bg_color, t.font, t.tagline FROM events e
    LEFT JOIN event_themes t ON t.id = e.current_theme_id WHERE e.status = 'published' ORDER BY e.year DESC, e.id DESC`);
  const stats = q.get(`SELECT (SELECT COUNT(*) FROM events WHERE status != 'draft') ev, (SELECT COUNT(*) FROM games WHERE published = 1) games,
    (SELECT COUNT(*) FROM applications) apps`)!;
  page(req, res, 'Etkinlikler', html`
  <section class="hero" data-parallax data-fx-hareket="${asset('/static/fx/hareket.min.js')}" data-fx-sahne="${asset('/static/fx/sahne.min.js')}" data-fx-lottie="${asset('/static/fx/lottie.min.js')}">
    <div class="parallax" aria-hidden="true">
      <img src="/static/img/piksel/jeton.svg" alt="" class="px px-1" data-speed="0.9" data-spin="40" width="48" height="48">
      <img src="/static/img/piksel/kalp.svg" alt="" class="px px-2" data-speed="0.45" data-spin="-12" width="40" height="35">
      <img src="/static/img/piksel/yildiz.svg" alt="" class="px px-3" data-speed="1.3" data-spin="30" width="44" height="39">
      <img src="/static/img/piksel/imlec.svg" alt="" class="px px-4" data-speed="0.7" width="28" height="32">
    </div>
    <div class="hero-copy">
      <h1 class="hero-title"><span>Kamp.</span><span>Takım.</span><span>Tek tema.</span><span>Bir oyun.</span></h1>
      <p class="lede">Balıkesir Üniversitesi öğrencileri için oyun geliştirme kampı ve game jam. Başvur, eğitimlere katıl, takımınla bir oyun çıkar, jüriye sun.</p>
      <p class="hero-cta"><a class="btn" href="#etkinlikler">Etkinlikleri gör</a><a class="btn btn-ghost" href="/oyunlar">Oyunları oyna</a></p>
    </div>
    <div class="hero-3d" data-sahne aria-hidden="true"></div>
    <dl class="hud-serit" aria-label="Platform istatistikleri">
      <div><dt>Etkinlik</dt><dd><b>${stats.ev}</b></dd></div>
      <div><dt>Başvuru</dt><dd><b>${stats.apps}</b></dd></div>
      <div><dt>Yayınlanan oyun</dt><dd><b>${stats.games}</b></dd></div>
      <div class="hud-can" aria-hidden="true"><dt>Can</dt><dd><i></i><i></i><i></i></dd></div>
    </dl>
  </section>
  <section class="yolculuk" data-parallax>
    <canvas class="dotgrid" data-dotgrid aria-hidden="true"></canvas>
    <div class="parallax" aria-hidden="true">
      <img src="/static/img/piksel/kol.svg" alt="" class="px px-5" data-speed="0.6" data-spin="-8" width="112" height="64">
      <img src="/static/img/piksel/kartus.svg" alt="" class="px px-6" data-speed="1.1" data-spin="14" width="70" height="63">
      <img src="/static/img/piksel/jeton.svg" alt="" class="px px-7" data-speed="0.35" data-spin="-30" width="32" height="32">
    </div>
    <h2 class="yol-baslik" data-reveal>Başvurudan ödül törenine kadar her adım tek yerde.</h2>
    <ol class="yol" data-yol>
      <li class="yol-cizgi" aria-hidden="true"><i></i></li>
      <li class="yol-adim"><b>Başvur</b><p>Formu doldur, deneyimini ve ilgi alanını yaz. Organizatör başvuruları buradan değerlendirir.</p></li>
      <li class="yol-adim"><b>Eğitimlere katıl</b><p>Kamp boyunca eğitimlere gel. Yoklama, ekrandaki QR kodu telefonla okutarak alınır.</p></li>
      <li class="yol-adim"><b>Jam'de oyununu yap</b><p>Tema açıklanınca sayaç başlar. Takımınla oyunu bitir, süre dolmadan teslim et.</p></li>
      <li class="yol-adim"><b>Jüriye sun</b><p>Jüri oyunları puanlar, ziyaretçiler tarayıcıda oynayıp oy verir.</p></li>
      <li class="yol-adim yol-son"><span class="yol-lottie" data-lottie="/static/fx/seviye-tamam.json" aria-hidden="true"></span><b>Sonuçları gör</b><p>Kazananlar açıklanır. Katılım belgeni herkes QR ile doğrulayabilir.</p></li>
    </ol>
  </section>
  <section id="etkinlikler">
    <h2 class="section-h" data-reveal>Güncel etkinlikler</h2>
    ${events.length ? html`<div class="carts">${events.map((e) => html`
      <a class="cart" href="/e/${e.slug}" style="--brand:${e.primary_color};--accent:${e.accent_color}">
        <span class="cart-notch" aria-hidden="true"></span>
        <span class="cart-label">
          <span class="cart-year">${e.year}</span>
          <strong style="view-transition-name:evt-${e.id}">${e.name}</strong>
          <span class="cart-tag">${e.tagline}</span>
        </span>
        ${levelMap(e.phase, `lm-${e.id}`)}
      </a>`)}</div>` : empty('Şu an yayında etkinlik yok. Geçmiş etkinliklere arşivden göz atabilirsin.')}
  </section>`);
});

/* ---------- Etkinlik sayfası (etkinliğe özel tema) ---------- */
pub.get('/e/:slug', (req, res) => {
  const preview = req.query.tema ? Number(req.query.tema) : undefined;
  const { ev, theme } = loadEvent(req.params.slug, req, preview);
  if (preview) {
    // Tema ön izlemesi yalnızca organizatöre ve yalnızca kendi etkinliğinin temaları için
    const roles = eventRoles(req.user?.id, ev.id);
    const ok = (roles.has('organizer') || req.user?.is_admin) && q.get('SELECT 1 FROM event_themes WHERE id = ? AND event_id = ?', preview, ev.id);
    if (!ok) throw notFound();
  }
  const staff = q.all(`SELECT u.name, r.role FROM event_roles r JOIN users u ON u.id = r.user_id WHERE r.event_id = ? AND r.role IN ('organizer','trainer','assistant','jury') ORDER BY r.role, u.name`, ev.id);
  const sponsors = q.all('SELECT * FROM sponsors WHERE event_id = ? ORDER BY cash_kurus DESC', ev.id);
  const trainings = q.all('SELECT * FROM trainings WHERE event_id = ? ORDER BY starts_at', ev.id);
  const theme_ = revealedTheme(ev);
  const appOpen = ev.app_open && ev.app_close && new Date(ev.app_open) <= new Date() && new Date() <= new Date(ev.app_close);
  const games = q.all(`SELECT g.id, g.title, g.genre, t.name team, t.color FROM games g JOIN teams t ON t.id = g.team_id WHERE g.event_id = ? AND g.published = 1`, ev.id);
  const showResults = resultsPublic(ev);
  const res_ = showResults ? results(ev.id).slice(0, 3) : [];
  const nextTarget = ev.phase === 'application' ? [ev.app_close, 'Başvurular kapanıyor'] : ev.phase === 'training' ? [ev.jam_start, 'Jam başlıyor'] :
    ev.phase === 'jam' ? (theme_ ? [ev.jam_end, 'Teslime kalan'] : [ev.theme_reveal_at, 'Tema açıklanıyor']) : ev.phase === 'judging' ? [ev.results_at, 'Sonuçlar açıklanıyor'] : [null, ''];
  const byRole = (r: string) => staff.filter((s) => s.role === r).map((s) => s.name).join(', ') || '—';
  page(req, res, ev.name, html`
  ${preview || ev.status === 'draft' ? html`<div class="preview-bar">Ön izleme modu: ${ev.status === 'draft' ? 'bu etkinlik henüz yayında değil' : `tema sürümü #${preview}`}.</div>` : ''}
  <section class="ev-hero layout-${theme.layout}">
    <div>
      <p class="ev-meta">${ev.year} sezonu, ${ev.location}</p>
      <h1 class="ev-title" style="view-transition-name:evt-${ev.id}">${ev.name}</h1>
      <p class="lede">${(theme as any).tagline}</p>
      <div class="row gap">
        ${appOpen ? html`<a class="btn btn-lg" href="/e/${ev.slug}/basvur">Başvur</a>` : ''}
        ${games.length ? html`<a class="btn btn-ghost" href="#oyunlar">Oyunları oyna</a>` : ''}
      </div>
    </div>
    ${countdown(nextTarget[0], String(nextTarget[1]))}
  </section>
  ${levelMap(ev.phase, `lm-${ev.id}`)}
  ${ev.phase === 'jam' || ev.phase === 'judging' || ev.phase === 'completed' ? html`<section class="theme-reveal ${theme_ ? 'open' : 'sealed'}">
      <span>Yarışma teması</span>
      ${theme_ ? html`<strong>${theme_}</strong>` : html`<strong aria-label="Henüz açıklanmadı">? ? ?</strong><small>${fmtDate(ev.theme_reveal_at)} tarihinde açılacak</small>`}
    </section>` : ''}
  <div class="cols">
    <section class="panel"><h2>Etkinlik hakkında</h2>${para(ev.description)}
      <h3>Kurallar</h3>${para(ev.rules)}
      <dl class="facts">
        <div><dt>Başvuru</dt><dd>${fmtDate(ev.app_open, false)} – ${fmtDate(ev.app_close, false)}</dd></div>
        <div><dt>Kamp</dt><dd>${fmtDate(ev.training_start, false)}</dd></div>
        <div><dt>Jam</dt><dd>${fmtDate(ev.jam_start)} – ${fmtDate(ev.jam_end)}</dd></div>
        <div><dt>Kontenjan</dt><dd>${ev.quota_programmer} programcı, ${ev.quota_designer} tasarımcı</dd></div>
        <div><dt>İletişim</dt><dd>${ev.contact}</dd></div>
      </dl>
    </section>
    <aside class="stack">
      <section class="panel"><h2>Ekip</h2><dl class="facts">
        <div><dt>Organizatörler</dt><dd>${byRole('organizer')}</dd></div>
        <div><dt>Eğitmenler</dt><dd>${byRole('trainer')}</dd></div>
        <div><dt>Yardımcı eğitmenler</dt><dd>${byRole('assistant')}</dd></div>
        <div><dt>Jüri</dt><dd>${byRole('jury')}</dd></div></dl></section>
      ${sponsors.length ? html`<section class="panel"><h2>Sponsorlar</h2><ul class="sponsors">${sponsors.map((s) => html`<li><a href="${safeUrl(s.url)}" rel="noopener nofollow" target="_blank">${s.name}</a><small>${s.tier}</small></li>`)}</ul></section>` : ''}
    </aside>
  </div>
  ${trainings.length ? html`<section class="panel"><h2>Kamp programı</h2><ol class="schedule">${trainings.map((t) => html`<li><time>${fmtDate(t.starts_at)}</time><b>${t.title}</b><span>${t.location}, ${t.planned_minutes} dk</span></li>`)}</ol></section>` : ''}
  ${res_.length ? html`<section class="panel podium-wrap"><h2>Kazananlar</h2><ol class="podium">${res_.map((r) => html`<li class="p${r.rank}"><span class="pix">${r.rank}.</span><a href="/oyun/${r.game_id}" style="view-transition-name:game-${r.game_id}">${r.title}</a><small>${r.team}, ${r.score} puan</small></li>`)}</ol></section>` : ''}
  ${games.length ? html`<section id="oyunlar"><h2 class="section-h">Oyunlar</h2><div class="games">${games.map((g) => html`<a class="game-card" href="/oyun/${g.id}" style="--team:${g.color}"><b style="view-transition-name:game-${g.id}">${g.title}</b><span>${g.team}</span><small>${g.genre}</small></a>`)}</div></section>` : ''}
  <section class="panel faq"><h2>Sık sorulanlar</h2>
    <details><summary>Kimler başvurabilir?</summary><p>Yalnızca Balıkesir Üniversitesi öğrencileri. Başvuruda @ogr.balikesir.edu.tr e-postanı doğrulaman ve güncel transkriptini yüklemen gerekir.</p></details>
    <details><summary>Takımlar nasıl kuruluyor?</summary><p>Katılımını onaylayan öğrenciler kurallara göre dengeli ve rastgele dağıtılır; her takımda programcı ve tasarımcı bulunur.</p></details>
    <details><summary>Daha önce reddedildim, yine başvurabilir miyim?</summary><p>Evet. Önceki başvurun sistemde tanınır ve değerlendirmede öncelik puanı alırsın.</p></details>
  </section>`, { theme, description: `${ev.name}: ${(theme as any).tagline ?? ""} Bölüm haritası, takvim, ekip ve oyunlar.` });
});

/* ---------- Başvuru ---------- */
const faculties = () => q.all('SELECT * FROM faculties ORDER BY name');
const departments = () => q.all('SELECT * FROM departments ORDER BY name');

function applyForm(req: Request, ev: Row, a: Row = {}) {
  const opt = JSON.parse(ev.optional_fields) as Record<string, boolean>;
  const deps = departments();
  return html`<form method="post" enctype="multipart/form-data" class="apply-form" data-validate>
    ${csrfField(req.csrf)}
    <fieldset><legend>Kimlik ve iletişim</legend><div class="grid2">
      ${field('Ad soyad', 'full_name', { required: true, value: a.full_name, attrs: 'autocomplete="name" maxlength="120"' })}
      ${field('Öğrenci numarası', 'student_no', { required: true, value: a.student_no, attrs: 'inputmode="numeric" pattern="\\d{9,12}" maxlength="12"', hint: '9–12 haneli' })}
      ${field('Üniversite e-postası', 'email', { type: 'email', required: true, value: a.email, attrs: `pattern=".+@(${config.allowedEmailDomains.map((d) => d.replace(/\./g, '\\.')).join('|')})$"`, hint: `Yalnızca @${config.allowedEmailDomains[0]} adresleri` })}
      ${field('Telefon', 'phone', { type: 'tel', required: true, value: a.phone, attrs: 'autocomplete="tel" pattern="(\\+90|0)?5\\d{9}"', hint: '05xx xxx xx xx' })}
    </div></fieldset>
    <fieldset><legend>Öğrenim</legend><div class="grid2">
      ${select('Fakülte / yüksekokul', 'faculty_id', faculties().map((f) => [f.id, f.name]), a.faculty_id, true, 'data-faculty')}
      <div class="field"><label for="f_department_id">Bölüm<span class="req" aria-hidden="true">*</span></label>
        <select id="f_department_id" name="department_id" required data-department>
          <option value="">Önce fakülte seçin…</option>
          ${deps.map((d) => html`<option value="${d.id}" data-fac="${d.faculty_id}" ${String(a.department_id) === String(d.id) ? raw('selected') : ''}>${d.name}</option>`)}
        </select></div>
      ${select('Sınıf', 'grade_year', [1, 2, 3, 4, 5, 6].map((n) => [n, `${n}. sınıf`]), a.grade_year)}
      ${field('Genel not ortalaması', 'gpa', { type: 'number', required: true, value: a.gpa, attrs: 'step="0.01" min="0" max="4"' })}
    </div></fieldset>
    <fieldset><legend>Kategori</legend>
      <div class="choice-row" role="radiogroup">
        ${(['programmer', 'designer'] as const).map((c) => html`<label class="choice"><input type="radio" name="category" value="${c}" required ${a.category === c ? raw('checked') : ''}>
          <span><b>${c === 'programmer' ? 'Programcı' : 'Tasarımcı'}</b><small>${c === 'programmer' ? 'Oyun mantığı, motor, kod' : 'Görsel, animasyon, ses, UI'}</small></span></label>`)}
      </div></fieldset>
    <fieldset><legend>Transkript</legend>
      ${field('Transkript (PDF, en fazla 10 MB)', 'transcript', { type: 'file', required: !a.id, attrs: 'accept="application/pdf" data-maxbytes="10485760"', hint: a.id ? 'Yeni dosya yüklemezsen mevcut transkript korunur.' : 'Öğrenci belgesi niteliğinde güncel transkript.' })}
    </fieldset>
    <fieldset><legend>Deneyim</legend>
      ${field('GitHub profili', 'github', { type: 'url', required: opt.github, value: a.github, attrs: 'placeholder="https://github.com/kullanici"' })}
      ${field('Portfolyo', 'portfolio', { type: 'url', required: opt.portfolio, value: a.portfolio })}
      ${field('Önceki oyun geliştirme deneyimi', 'experience', { textarea: true, required: opt.experience, value: a.experience, attrs: 'maxlength="2000"' })}
      ${field('Bildiğin teknoloji ve araçlar', 'tools', { required: opt.tools, value: a.tools, attrs: 'maxlength="300" placeholder="Unity, Godot, Aseprite, Blender…"' })}
      ${field('Neden katılmak istiyorsun?', 'motivation', { textarea: true, required: opt.motivation, value: a.motivation, attrs: 'maxlength="2000"' })}
    </fieldset>
    <label class="consent"><input type="checkbox" name="kvkk" value="1" required> Kişisel verilerimin yalnızca bu etkinliğin seçim ve organizasyon süreçleri için işlenmesini kabul ediyorum.</label>
    <button class="btn btn-lg">${a.id ? 'Başvurumu güncelle' : 'Başvurumu gönder'}</button>
  </form>`;
}

pub.get('/e/:slug/basvur', (req, res) => {
  const { ev, theme } = loadEvent(req.params.slug, req);
  const open = ev.app_open && new Date(ev.app_open) <= new Date() && new Date() <= new Date(ev.app_close);
  page(req, res, 'Başvuru', html`<section class="narrow">
    <a href="/e/${ev.slug}" class="back">${ev.name}</a>
    <h1>Başvuru formu</h1>
    ${open ? html`<p class="muted">Başvurular ${fmtDate(ev.app_close)} tarihinde kapanır. Formu gönderdikten sonra üniversite e-postana gelen bağlantıyla adresini doğrulaman gerekiyor.</p>${applyForm(req, ev)}`
      : empty('Bu etkinliğin başvuru dönemi şu an açık değil.')}</section>`, { theme });
});

function readApplication(b: Record<string, unknown>, ev: Row) {
  const opt = JSON.parse(ev.optional_fields) as Record<string, boolean>;
  const domains = config.allowedEmailDomains;
  const email = v.str(b, 'email', 'E-posta', { max: 120, pattern: /^[^\s@]+@[^\s@]+$/ }).toLowerCase();
  if (!domains.some((d) => email.endsWith('@' + d))) throw badRequest(`Yalnızca BAÜN öğrencileri başvurabilir: @${domains[0]} uzantılı e-posta kullanın.`);
  const faculty_id = v.int(b, 'faculty_id', 'Fakülte', 1, 1e6);
  const department_id = v.int(b, 'department_id', 'Bölüm', 1, 1e6);
  if (!q.get('SELECT 1 FROM departments WHERE id = ? AND faculty_id = ?', department_id, faculty_id)) throw badRequest('Bölüm seçilen fakülteye ait değil.');
  const opt_ = (k: string, label: string, url = false) => (opt[k] ? (url ? v.url(b, k, label, true) : v.str(b, k, label, { max: 2000 })) : url ? v.url(b, k, label) : v.opt(b, k, label));
  if (b.kvkk !== '1') throw badRequest('Devam etmek için aydınlatma metnini onaylayın.');
  return {
    full_name: v.str(b, 'full_name', 'Ad soyad', { min: 3, max: 120 }),
    student_no: v.str(b, 'student_no', 'Öğrenci numarası', { pattern: /^\d{9,12}$/, msg: 'Öğrenci numarası 9–12 haneli olmalı.' }),
    phone: v.str(b, 'phone', 'Telefon', { pattern: /^(\+90|0)?5\d{9}$/, msg: 'Telefon 05xxxxxxxxx biçiminde olmalı.' }).replace(/^(\+90|0)/, '0'),
    email, faculty_id, department_id,
    grade_year: v.int(b, 'grade_year', 'Sınıf', 1, 6),
    gpa: v.num(b, 'gpa', 'Not ortalaması', 0, 4),
    category: v.oneOf(b, 'category', 'Kategori', ['programmer', 'designer'] as const),
    github: opt_('github', 'GitHub', true), portfolio: opt_('portfolio', 'Portfolyo', true),
    experience: opt_('experience', 'Deneyim'), tools: opt_('tools', 'Araçlar'), motivation: opt_('motivation', 'Motivasyon'),
  };
}

const upTranscript = memUpload(config.maxTranscriptBytes).single('transcript');
pub.post('/e/:slug/basvur', upTranscript, verifyCsrf, ah(async (req, res) => {
  const { ev } = loadEvent(req.params.slug, req);
  if (!(ev.app_open && new Date(ev.app_open) <= new Date() && new Date() <= new Date(ev.app_close))) throw badRequest('Başvuru dönemi açık değil.');
  const d = readApplication(req.body, ev);
  if (!req.file) throw badRequest('Transkript yüklemek zorunludur.');
  const file = storeFile(req.file.buffer, 'pdf', 'private');
  const verifyTok = randomToken();
  try {
    tx(() => {
      const id = q.run(`INSERT INTO applications(event_id, full_name, student_no, phone, email, faculty_id, department_id, grade_year, gpa, category,
        transcript_file, github, portfolio, experience, tools, motivation, prior_rejections) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        ev.id, d.full_name, d.student_no, d.phone, d.email, d.faculty_id, d.department_id, d.grade_year, d.gpa, d.category, file,
        d.github, d.portfolio, d.experience, d.tools, d.motivation, priorRejections(d.student_no, ev.id)).id;
      // Başvuru sahibi için hesap (henüz parolasız) + e-posta doğrulama belirteci
      let u = q.get('SELECT id FROM users WHERE email = ?', d.email);
      if (!u) u = { id: q.run('INSERT INTO users(email, name, password_hash, must_change_pw) VALUES (?,?,NULL,1)', d.email, d.full_name).id };
      q.run('UPDATE applications SET user_id = ? WHERE id = ?', u.id, id);
      q.run(`INSERT INTO auth_tokens(user_id, purpose, token_hash, expires_at) VALUES (?, 'verify_email', ?, datetime('now','+48 hours'))`, u.id, sha256(verifyTok + ':' + id));
      const [s1, b1] = TEMPLATES.applicationReceived(d.full_name, ev.name);
      enqueueMail(d.email, s1, b1);
      const [s2, b2] = TEMPLATES.verifyEmail(d.full_name, `${config.baseUrl}/basvuru/dogrula/${id}/${verifyTok}`);
      enqueueMail(d.email, s2, b2);
      audit(null, 'application.create', 'application', id, undefined, req.ip);
    });
  } catch (e) {
    if (String(e).includes('UNIQUE')) throw conflict('Bu öğrenci numarası veya e-posta ile bu etkinliğe zaten başvuru yapılmış. Mevcut başvurunu panelinden güncelleyebilirsin.');
    throw e;
  }
  page(req, res, 'Başvuru alındı', html`<section class="narrow center-card panel">
    <div class="big-check" aria-hidden="true">✓</div><h1>Başvurun alındı</h1>
    <p>${d.email} adresine bir doğrulama bağlantısı gönderdik. Başvurun, e-postanı doğruladıktan sonra değerlendirmeye alınır.</p>
    <a class="btn" href="/e/${ev.slug}">Etkinliğe dön</a></section>`);
}));

pub.get('/basvuru/dogrula/:id/:token', (req, res) => {
  const id = Number(req.params.id);
  const ok = tx(() => {
    const t = q.get(`SELECT * FROM auth_tokens WHERE token_hash = ? AND purpose='verify_email' AND used_at IS NULL AND expires_at > datetime('now')`, sha256(req.params.token + ':' + id));
    if (!t) return false;
    q.run(`UPDATE auth_tokens SET used_at = datetime('now') WHERE id = ?`, t.id);
    q.run('UPDATE applications SET email_verified = 1 WHERE id = ? AND user_id = ?', id, t.user_id);
    // Başvuru sahibi sonucu takip edebilsin diye parola belirleme bağlantısı
    return t.user_id;
  });
  if (!ok) return page(req, res, 'Doğrulama', html`<section class="narrow panel"><h1>Bağlantı geçersiz</h1><p>Bağlantı kullanılmış veya süresi dolmuş.</p></section>`, { status: 410 });
  const tok = randomToken();
  const hasPw = q.get('SELECT password_hash FROM users WHERE id = ?', ok)?.password_hash;
  if (!hasPw) q.run(`INSERT INTO auth_tokens(user_id, purpose, token_hash, expires_at) VALUES (?, 'activate', ?, datetime('now','+24 hours'))`, ok, sha256(tok));
  page(req, res, 'E-posta doğrulandı', html`<section class="narrow center-card panel"><div class="big-check" aria-hidden="true">✓</div>
    <h1>E-postan doğrulandı</h1><p>Başvurun artık değerlendirmede. ${hasPw ? 'Sonucu panelinden takip edebilirsin.' : 'Başvurunu güncellemek ve sonucu takip etmek için bir parola belirle.'}</p>
    <a class="btn" href="${hasPw ? '/panel' : '/aktivasyon/' + tok}">${hasPw ? 'Panele git' : 'Parola belirle'}</a></section>`);
});

/* ---------- Oyun sayfası: HTML5 oyunlar ayrı origin + sandbox iframe ile izole ---------- */
pub.get('/oyun/:id', (req, res) => {
  const g = q.get(`SELECT g.*, t.name team, t.color, e.slug, e.name ev_name, e.status ev_status, e.id ev_id, e.current_theme_id FROM games g JOIN teams t ON t.id = g.team_id JOIN events e ON e.id = g.event_id WHERE g.id = ?`, Number(req.params.id));
  const isOrg = g && (eventRoles(req.user?.id, g.ev_id).has('organizer') || req.user?.is_admin);
  const isMember = g && req.user && q.get('SELECT 1 FROM team_members WHERE team_id = ? AND user_id = ?', g.team_id, req.user.id);
  const isJury = g && eventRoles(req.user?.id, g.ev_id).has('jury');
  if (!g || (!g.published && !isOrg && !isMember && !isJury)) throw notFound('Oyun bulunamadı.');
  const theme = q.get<Theme>('SELECT * FROM event_themes WHERE id = ?', g.current_theme_id);
  const ver = q.get('SELECT * FROM game_versions WHERE id = ?', g.final_version_id ?? 0) ?? q.get('SELECT * FROM game_versions WHERE game_id = ? ORDER BY version DESC LIMIT 1', g.id);
  const members = q.all('SELECT u.name, tm.category, tm.task FROM team_members tm JOIN users u ON u.id = tm.user_id WHERE tm.team_id = ?', g.team_id);
  const voted = req.user ? q.get('SELECT game_id FROM votes WHERE event_id = ? AND user_id = ?', g.event_id, req.user.id) : null;
  const shots = q.all('SELECT file FROM media_posts WHERE event_id = ? AND caption LIKE ? AND hidden = 0 LIMIT 6', g.event_id, `[oyun:${g.id}]%`);
  page(req, res, g.title, html`<section class="game-page">
    <a class="back" href="/e/${g.slug}">${g.ev_name}</a>
    <header class="game-head" style="--team:${g.color}"><h1 style="view-transition-name:game-${g.id}">${g.title}</h1><p>${g.team} takımının oyunu. ${g.genre}${g.engine ? `, ${g.engine}` : ''}</p>
      ${!g.published ? html`<span class="chip chip-draft">Yayında değil</span>` : ''}</header>
    ${ver?.html5_dir ? gamePlayer(g, ver.html5_dir, g.published && req.user ? `/oyun/${Number(g.id)}/skor` : undefined) : html`<p class="panel muted">Bu oyunun tarayıcıda oynanabilir bir HTML5 sürümü yok. Aşağıdaki indirme bağlantısını kullanabilirsin.</p>`}
    <div class="cols"><section class="panel"><h2>Oyun hakkında</h2>${para(g.description)}
      <h3>Nasıl oynanır?</h3>${para(g.instructions)}
      <dl class="facts"><div><dt>Teknolojiler</dt><dd>${g.tech || '—'}</dd></div>
        <div><dt>Kaynak kod</dt><dd>${g.repo_url ? html`<a href="${safeUrl(g.repo_url)}" rel="noopener nofollow" target="_blank">GitHub deposu</a>` : '—'}</dd></div>
        <div><dt>İndir</dt><dd>${g.download_url ? html`<a href="${safeUrl(g.download_url)}" rel="noopener nofollow" target="_blank">İndirme bağlantısı</a>` : '—'}</dd></div>
        <div><dt>Tanıtım videosu</dt><dd>${g.video_url ? html`<a href="${safeUrl(g.video_url)}" rel="noopener nofollow" target="_blank">İzle</a>` : '—'}</dd></div>
        <div><dt>Teslim sürümü</dt><dd>${ver ? `v${ver.version}, ${fmtDate(ver.created_at)}` : '—'}</dd></div></dl></section>
    <aside class="stack">
      ${g.published && ver?.html5_dir ? html`<section class="panel scoreboard"><h2>Skor tablosu</h2>
        ${leaderboard(topScores(g.id, req.user?.id))}
        <small class="muted">${req.user ? 'Oyun bittiğinde skorun kendiliğinden kaydedilir.' : html`Skorunu tabloya yazdırmak için <a href="/giris?next=/oyun/${g.id}">giriş yap</a>.`}
          Skorları oyun bildirir, doğrulanmaz; jüri puanına etkisi yoktur.</small></section>` : ''}
      <section class="panel"><h2>Takım</h2><ul class="members">${members.map((m) => html`<li><b>${m.name}</b><small>${m.task || (m.category === 'programmer' ? 'Programcı' : 'Tasarımcı')}</small></li>`)}</ul></section>
      ${g.published && g.ev_status !== 'archived' ? html`<section class="panel vote"><h2>Halkın favorisi</h2>
        ${!req.user ? html`<p>Oy vermek için <a href="/giris?next=/oyun/${g.id}">giriş yap</a>.</p>` : voted ? html`<p>${voted.game_id === g.id ? 'Bu oyuna oy verdin.' : 'Bu etkinlikteki oyunu başka bir oyuna verdin.'}</p>`
          : html`<form method="post" action="/oyun/${g.id}/oy">${csrfField(req.csrf)}<button class="btn">Bu oyuna oy ver</button><small class="muted">Etkinlik başına bir oy hakkın var.</small></form>`}</section>` : ''}
    </aside></div>
    ${shots.length ? html`<div class="shots">${shots.map((s) => html`<img src="/medya/${s.file}" alt="Oyun ekran görüntüsü" loading="lazy">`)}</div>` : ''}
  </section>`, { theme, description: `${g.title}: ${g.team} takımının ${g.ev_name} oyunu. Tarayıcıda oyna, skor tablosuna gir.` });
});

const leaderboard = (rows: ScoreRow[]) => html`<ol class="leaderboard" data-leaderboard>${rows.map((r, i) => html`<li class="${r.me ? 'me' : ''}"><span class="pix">${i + 1}</span><b>${r.name}</b><output>${r.score.toLocaleString('tr-TR')}</output></li>`)}</ol>
  ${rows.length ? '' : html`<p class="muted" data-leaderboard-empty>Henüz skor yok. İlk rekoru sen kır.</p>`}`;

pub.post('/oyun/:id/skor', requireLogin, (req, res) => {
  const id = Number(req.params.id);
  const r = submitScore(id, req.user!.id, req.body?.score);
  res.json({ ...r, top: topScores(id, req.user!.id) });
});

pub.post('/oyun/:id/oy', requireLogin, (req, res) => {
  const g = q.get('SELECT id, event_id FROM games WHERE id = ?', Number(req.params.id));
  if (!g) throw notFound();
  castVote(g.event_id, g.id, req.user!.id);
  flash(res, 'ok', 'Oy verildi, teşekkürler!');
  res.redirect('/oyun/' + g.id);
});

/* ---------- Oyun galerisi: bütün etkinliklerde yayınlanan oyunlar ---------- */
pub.get('/oyunlar', (req, res) => {
  const year = Number(req.query.yil) || null;
  const genre = String(req.query.tur ?? '').slice(0, 40);
  const s = String(req.query.q ?? '').slice(0, 60);
  const where = ['g.published = 1', "e.status != 'draft'", '(g.title LIKE ? OR t.name LIKE ?)'];
  const params: Array<string | number> = [`%${s}%`, `%${s}%`];
  if (year) { where.push('e.year = ?'); params.push(year); }
  if (genre) { where.push('g.genre = ?'); params.push(genre); }
  const games = q.all(`SELECT g.id, g.title, g.genre, g.engine, t.name team, t.color, e.name ev_name, e.year,
      (SELECT v.html5_dir IS NOT NULL FROM game_versions v WHERE v.id = g.final_version_id) playable,
      (SELECT MAX(score) FROM game_scores gs WHERE gs.game_id = g.id) best,
      (SELECT COUNT(*) FROM votes vo WHERE vo.game_id = g.id) votes
    FROM games g JOIN teams t ON t.id = g.team_id JOIN events e ON e.id = g.event_id
    WHERE ${where.join(' AND ')} ORDER BY e.year DESC, g.title`, ...params);
  const years = q.all(`SELECT DISTINCT e.year FROM games g JOIN events e ON e.id = g.event_id WHERE g.published = 1 AND e.status != 'draft' ORDER BY e.year DESC`);
  const genres = q.all(`SELECT DISTINCT g.genre FROM games g JOIN events e ON e.id = g.event_id WHERE g.published = 1 AND e.status != 'draft' AND g.genre IS NOT NULL AND g.genre != '' ORDER BY g.genre`);
  page(req, res, 'Oyunlar', html`<h1>Oyun galerisi</h1>
    <p class="lede">Kamplarda ve jamlerde yapılan oyunlar. Tarayıcıda oynanabilenler kabinde açılır.</p>
    <form method="get" class="filters"><label class="sr" for="g-q">Oyun veya takım ara</label><input id="g-q" name="q" value="${s}" placeholder="Oyun veya takım ara">
      <label class="sr" for="g-yil">Yıl</label><select id="g-yil" name="yil"><option value="">Bütün yıllar</option>${years.map((y) => html`<option value="${y.year}" ${y.year === year ? raw('selected') : ''}>${y.year}</option>`)}</select>
      <label class="sr" for="g-tur">Tür</label><select id="g-tur" name="tur"><option value="">Bütün türler</option>${genres.map((x) => html`<option ${x.genre === genre ? raw('selected') : ''}>${x.genre}</option>`)}</select>
      <button class="btn btn-sm">Süz</button></form>
    ${games.length ? html`<div class="gallery">${games.map((g) => html`<a class="game-tile" href="/oyun/${g.id}" style="--team:${g.color}">
      <span class="tile-screen" aria-hidden="true">${pikselKapak(String(g.title))}${g.playable ? html`<span class="tile-play">Oyna</span>` : ''}</span>
      <b style="view-transition-name:game-${g.id}">${g.title}</b>
      <span class="tile-team">${g.team}</span>
      <small>${g.ev_name}</small>
      <span class="tile-stats">${g.genre ? html`<span>${g.genre}</span>` : ''}${g.engine ? html`<span>${g.engine}</span>` : ''}<span class="tile-rekor">${g.best ? html`Rekor ${Number(g.best).toLocaleString('tr-TR')}` : 'Rekor yok'}</span>${g.votes ? html`<span>${g.votes} oy</span>` : ''}</span>
    </a>`)}</div>` : empty('Aramana uyan oyun yok.')}`, { description: 'JAMHANE oyun galerisi: kamplarda ve game jamlerde yapılan oyunları tarayıcıda oyna, yıla ve türe göre süz.' });
});

/* ---------- Arşiv ---------- */
pub.get('/arsiv', (req, res) => {
  const year = Number(req.query.yil) || null;
  const s = String(req.query.q ?? '').slice(0, 60);
  const evs = q.all(`SELECT e.*, t.primary_color, t.accent_color, t.tagline,
      (SELECT COUNT(*) FROM games g WHERE g.event_id = e.id AND g.published = 1) games,
      (SELECT COUNT(*) FROM teams tt WHERE tt.event_id = e.id) teams
    FROM events e LEFT JOIN event_themes t ON t.id = e.current_theme_id
    WHERE e.status = 'archived' ${year ? 'AND e.year = ?' : ''} AND e.name LIKE ? ORDER BY e.year DESC`, ...(year ? [year, `%${s}%`] : [`%${s}%`]));
  const years = q.all(`SELECT DISTINCT year FROM events WHERE status = 'archived' ORDER BY year DESC`);
  page(req, res, 'Arşiv', html`<h1>Etkinlik arşivi</h1>
    <p class="lede">Tamamlanan her etkinlik kendi temasıyla burada kalır: oyunlar, kazananlar, program ve ekip.</p>
    <form class="filters" method="get"><label class="sr" for="qq">Ara</label><input id="qq" name="q" value="${s}" placeholder="Etkinlik adı ara">
      <select name="yil" aria-label="Yıl"><option value="">Tüm yıllar</option>${years.map((y) => html`<option ${y.year === year ? raw('selected') : ''}>${y.year}</option>`)}</select>
      <button class="btn btn-sm">Filtrele</button></form>
    ${evs.length ? html`<div class="carts">${evs.map((e) => html`<a class="cart" href="/arsiv/${e.slug}" style="--brand:${e.primary_color};--accent:${e.accent_color}">
      <span class="cart-notch" aria-hidden="true"></span><span class="cart-label"><span class="cart-year">${e.year}</span><strong style="view-transition-name:evt-${e.id}">${e.name}</strong>
      <span class="cart-tag">${e.teams} takım, ${e.games} oyun</span></span></a>`)}</div>` : empty('Aramana uyan arşiv kaydı yok.')}`);
});

pub.get('/arsiv/:slug', (req, res) => {
  const { ev, theme } = loadEvent(req.params.slug, req);
  if (ev.status !== 'archived') return res.redirect('/e/' + ev.slug);
  const res_ = results(ev.id);
  const awards = q.all('SELECT a.*, g.title FROM awards a LEFT JOIN games g ON g.id = a.game_id WHERE a.event_id = ? ORDER BY a.rank', ev.id);
  // Kişisel veriler (öğrenci no, e-posta, puanlar vb.) arşivde yayımlanmaz: yalnızca ad ve takım.
  const teams = q.all(`SELECT t.id, t.name, t.color, group_concat(u.name, ', ') members FROM teams t JOIN team_members tm ON tm.team_id = t.id JOIN users u ON u.id = tm.user_id WHERE t.event_id = ? GROUP BY t.id`, ev.id);
  const renk = new Map(teams.map((t) => [t.name as string, t.color as string]));
  const staff = q.all(`SELECT u.name, r.role FROM event_roles r JOIN users u ON u.id = r.user_id WHERE r.event_id = ? AND r.role != 'participant' ORDER BY r.role`, ev.id);
  const trainings = q.all('SELECT title, starts_at FROM trainings WHERE event_id = ? ORDER BY starts_at', ev.id);
  const sponsors = q.all('SELECT name, tier FROM sponsors WHERE event_id = ?', ev.id);
  const photos = q.all(`SELECT file, caption FROM media_posts WHERE event_id = ? AND visibility = 'public' AND hidden = 0 ORDER BY id DESC LIMIT 12`, ev.id);
  const st = q.get(`SELECT (SELECT COUNT(*) FROM applications WHERE event_id = ?) apps, (SELECT COUNT(*) FROM applications WHERE event_id = ? AND status='confirmed') part,
    (SELECT COALESCE(SUM(planned_minutes),0) FROM trainings WHERE event_id = ?) mins, (SELECT COUNT(*) FROM votes WHERE event_id = ?) votes`, ev.id, ev.id, ev.id, ev.id)!;
  page(req, res, ev.name + ' arşivi', html`
    <section class="ev-hero layout-${theme.layout}"><div><p class="ev-meta">Arşiv, ${ev.year}</p><h1 class="ev-title" style="view-transition-name:evt-${ev.id}">${ev.name}</h1><p class="lede">${(theme as any).tagline}</p></div>
      <div class="theme-reveal open"><span>Yarışma teması</span><strong>${ev.jam_theme ?? '—'}</strong></div></section>
    <div class="hud-row">
      <div><b>${st.apps}</b><span>başvuru</span></div><div><b>${st.part}</b><span>katılımcı</span></div>
      <div><b>${teams.length}</b><span>takım</span></div><div><b>${Math.round(st.mins / 60)}</b><span>saat eğitim</span></div><div><b>${st.votes}</b><span>halk oyu</span></div></div>
    <div class="cols"><section class="panel"><h2>Sonuçlar</h2>
      ${res_.length ? html`<ol class="podium" aria-label="İlk üç">${res_.slice(0, 3).map((r) => html`<li class="p${r.rank}" style="--team:${renk.get(r.team) ?? 'var(--brand)'}">
          <span class="podium-kapak" aria-hidden="true">${pikselKapak(String(r.title))}</span>
          <a href="/oyun/${r.game_id}" style="view-transition-name:game-${r.game_id}">${r.title}</a><small>${r.team}</small>
          <span class="basamak"><span class="pix">${r.rank}</span><b>${r.score}</b></span></li>`)}</ol>
        ${res_.length > 3 ? html`<ol class="ranklist" start="4">${res_.slice(3).map((r) => html`<li><span class="pix">${r.rank}</span><a href="/oyun/${r.game_id}" style="view-transition-name:game-${r.game_id}">${r.title}</a><small>${r.team}</small><b>${r.score}</b></li>`)}</ol>` : ''}` : empty('Sonuç kaydı yok.')}
      ${awards.length ? html`<h3>Ödüller</h3><ul class="awards">${awards.map((a) => html`<li><b>${a.name}</b> ${a.title ?? '—'}</li>`)}</ul>` : ''}
    </section>
    <aside class="stack"><section class="panel"><h2>Takımlar</h2><ul class="members">${teams.map((t) => html`<li style="--team:${t.color}"><b>${t.name}</b><small>${t.members}</small></li>`)}</ul></section>
      <section class="panel"><h2>Ekip</h2><ul class="members">${staff.map((s) => html`<li><b>${s.name}</b><small>${chip(s.role)}</small></li>`)}</ul></section>
      ${sponsors.length ? html`<section class="panel"><h2>Sponsorlar</h2><p>${sponsors.map((s) => s.name).join(', ')}</p></section>` : ''}
    </aside></div>
    <section class="panel"><h2>Eğitim programı</h2><ol class="schedule">${trainings.map((t) => html`<li><time>${fmtDate(t.starts_at, false)}</time><b>${t.title}</b></li>`)}</ol></section>
    ${photos.length ? html`<section><h2 class="section-h">Fotoğraflar</h2><div class="shots">${photos.map((p) => html`<figure><img src="/medya/${p.file}" alt="${p.caption}" loading="lazy"><figcaption>${p.caption}</figcaption></figure>`)}</div></section>` : ''}
  `, { theme, description: `${ev.name} arşivi: sonuçlar, takımlar, ödüller ve eğitim programı.` });
});

/* ---------- Belge doğrulama ---------- */
pub.get('/dogrula', (req, res) => {
  const code = String(req.query.kod ?? '').trim().toUpperCase().slice(0, 20);
  const c = code ? q.get(`SELECT c.*, u.name, e.name ev FROM certificates c JOIN users u ON u.id = c.user_id JOIN events e ON e.id = c.event_id WHERE c.code = ?`, code) : null;
  page(req, res, 'Belge doğrula', html`<section class="narrow"><h1>Belge doğrula</h1>
    <p class="muted">Belgenin üzerindeki numarayı gir veya QR kodunu okut.</p>
    <form method="get" class="filters"><label class="sr" for="kod">Belge numarası</label><input id="kod" name="kod" value="${code}" placeholder="JH-XXXXXXXXXX" required><button class="btn btn-sm">Doğrula</button></form>
    ${code ? c ? html`<div class="verdict ${c.revoked_at ? 'bad' : 'good'}">
        <strong>${c.revoked_at ? 'Bu belge iptal edilmiş, geçersizdir.' : 'Belge geçerli.'}</strong>
        <dl class="facts"><div><dt>Sahibi</dt><dd>${c.name}</dd></div><div><dt>Belge</dt><dd>${c.title}</dd></div>
        <div><dt>Etkinlik</dt><dd>${c.ev}</dd></div><div><dt>Düzenlenme</dt><dd>${fmtDate(c.issued_at, false)}</dd></div>
        ${c.revoked_at ? html`<div><dt>İptal</dt><dd>${fmtDate(c.revoked_at, false)}: ${c.revoke_reason}</dd></div>` : ''}</dl></div>`
      : html`<div class="verdict bad"><strong>Bu numarayla kayıtlı bir belge bulunamadı.</strong></div>` : ''}
  </section>`);
});

export { money };
