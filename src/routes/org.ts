import { Router, type Request, type Response } from 'express';
import QRCode from 'qrcode';
import { q, tx, type Row } from '../db/index.js';
import { html, raw, csrfField, field, select, fmtDate, para, empty, chip, meter, money, levelMap, tr, PHASES, FONTS, PATTERNS, countdown, type Theme, type Safe } from '../lib/html.js';
import { ah, page, flash, requireLogin, assertEventRole, intParam } from '../lib/http.js';
import { v, toLocalInput } from '../lib/validate.js';
import { config } from '../config.js';
import { badRequest, notFound } from '../lib/errors.js';
import { audit, randomToken, sha256 } from '../lib/security.js';
import { enqueueMail, notify, processOutbox } from '../lib/mail.js';
import { ranking, acceptApplication, setStatus, expireInvitations, fetchGithub } from '../services/selection.js';
import { approveDuration, adjustPayout, markPaid, qrToken, setAttendance, attendanceRate } from '../services/camp.js';
import { planTeams, confirmedParticipants, applyPlan, moveMember } from '../services/teams.js';
import { validateWeights, results, autoIssueCertificates, certCode } from '../services/jam.js';
import { toCsv } from '../lib/csv.js';

export const org = Router();
org.use('/org', requireLogin);

interface Ctx { ev: Row; theme: Theme }
function ctx(req: Request): Ctx {
  const id = intParam(req.params.id);
  assertEventRole(req, id, 'organizer');
  const ev = q.get('SELECT * FROM events WHERE id = ?', id);
  if (!ev) throw notFound();
  return { ev, theme: q.get<Theme>('SELECT * FROM event_themes WHERE id = ?', ev.current_theme_id)! };
}

/** Menü, etkinliğin akışına göre gruplu: hazırlık → seçim → kamp → jam → iletişim ve kayıtlar. */
const MENU = [
  ['Genel', [['', 'Özet'], ['ayarlar', 'Ayarlar'], ['tema', 'Tema'], ['ekip', 'Ekip']]],
  ['Seçim', [['basvurular', 'Başvurular'], ['kriterler', 'Kriterler']]],
  ['Kamp', [['egitimler', 'Eğitimler'], ['hakedis', 'Hakediş']]],
  ['Jam', [['takimlar', 'Takımlar'], ['jam', 'Jam'], ['juri', 'Jüri ve sonuç']]],
  ['İletişim ve kayıtlar', [['duyurular', 'Duyurular'], ['butce', 'Bütçe'], ['sertifikalar', 'Belgeler'], ['eposta', 'E-posta']]],
] as const;

function shell(req: Request, res: Response, c: Ctx, tab: string, title: string, body: Safe) {
  page(req, res, `${title}: ${c.ev.name}`, html`<div class="org">
    <aside class="org-side"><a class="back" href="/panel">Panelim</a><h2>${c.ev.name}</h2>${chip(c.ev.status)}
      <nav aria-label="Organizasyon menüsü"><ul class="org-nav">${MENU.map(([g, items]) => html`<li class="org-grp"><span class="org-grp-ad">${g}</span><ul>${items.map(([k, l]) => html`<li><a href="/org/${c.ev.id}${k ? '/' + k : ''}" ${tab === k ? raw('aria-current="page"') : ''}>${l}</a></li>`)}</ul></li>`)}</ul></nav>
      <a class="btn btn-sm btn-ghost" href="/e/${c.ev.slug}">Etkinlik sayfası</a></aside>
    <section class="org-main"><h1>${title}</h1>${body}</section></div>`, { theme: c.theme });
}
const back = (res: Response, c: Ctx, tab: string, msg?: string) => { if (msg) flash(res, 'ok', msg); res.redirect(`/org/${c.ev.id}/${tab}`); };

/* ---------- Özet ---------- */
org.get('/org/:id', (req, res) => {
  const c = ctx(req);
  const id = c.ev.id;
  const st = q.get(`SELECT
    (SELECT COUNT(*) FROM applications WHERE event_id = ?) apps,
    (SELECT COUNT(*) FROM applications WHERE event_id = ? AND email_verified = 0) unverified,
    (SELECT COUNT(*) FROM applications WHERE event_id = ? AND status IN ('accepted','confirmed') AND category='programmer') prog,
    (SELECT COUNT(*) FROM applications WHERE event_id = ? AND status IN ('accepted','confirmed') AND category='designer') des,
    (SELECT COUNT(*) FROM applications WHERE event_id = ? AND status = 'confirmed') confirmed,
    (SELECT COUNT(*) FROM applications WHERE event_id = ? AND prior_rejections > 0) repeat,
    (SELECT COUNT(*) FROM teams WHERE event_id = ?) teams,
    (SELECT COUNT(*) FROM games WHERE event_id = ? AND final_version_id IS NOT NULL) finals,
    (SELECT COUNT(*) FROM support_tickets WHERE event_id = ? AND status != 'resolved') tickets,
    (SELECT COUNT(*) FROM email_outbox WHERE status = 'failed') mailfail`, id, id, id, id, id, id, id, id, id)!;
  const byFac = q.all(`SELECT f.name, COUNT(*) n FROM applications a JOIN faculties f ON f.id = a.faculty_id WHERE a.event_id = ? GROUP BY f.id ORDER BY n DESC`, id);
  const byYear = q.all(`SELECT grade_year y, COUNT(*) n FROM applications WHERE event_id = ? GROUP BY grade_year ORDER BY y`, id);
  const maxF = Math.max(1, ...byFac.map((f) => f.n)), maxY = Math.max(1, ...byYear.map((f) => f.n));
  shell(req, res, c, '', 'Özet', html`${levelMap(c.ev.phase)}
    <form method="post" action="/org/${id}/asama" class="row gap phase-ctl">${csrfField(req.csrf)}<label for="ph">Aşamayı değiştir</label>
      <select id="ph" name="phase">${PHASES.map((p) => html`<option value="${p.key}" ${p.key === c.ev.phase ? raw('selected') : ''}>${p.label}</option>`)}</select><button class="btn btn-sm">Uygula</button></form>
    <div class="hud-row hud-org">
      ${[[st.prog, c.ev.quota_programmer, 'programcı kontenjanı'], [st.des, c.ev.quota_designer, 'tasarımcı kontenjanı'], [st.finals, st.teams, 'takım final teslim etti']].map(([n, of, l]) => html`<div class="hud-oran">
        <b>${n}/${of}</b><span>${l}</span><i class="oran" style="--w:${of ? Math.min(100, Math.round((Number(n) / Number(of)) * 100)) : 0}%" aria-hidden="true"></i></div>`)}
      <div><b>${st.apps}</b><span>başvuru</span></div><div><b>${st.confirmed}</b><span>onaylı katılımcı</span></div><div><b>${st.teams}</b><span>takım</span></div></div>
    ${st.unverified || st.tickets || st.mailfail ? html`<ul class="alerts">
      ${st.unverified ? html`<li>${st.unverified} başvurunun e-postası doğrulanmadı.</li>` : ''}
      ${st.tickets ? html`<li><a href="/org/${id}/jam">${st.tickets} açık destek talebi</a> var.</li>` : ''}
      ${st.mailfail ? html`<li><a href="/org/${id}/eposta">${st.mailfail} e-posta gönderilemedi</a>, yeniden deneniyor.</li>` : ''}</ul>` : ''}
    <div class="cols"><section class="panel"><h2>Fakülteye göre başvuru</h2><ul class="bars">${byFac.map((f) => html`<li><span>${f.name}</span><i style="--w:${(f.n / maxF) * 100}%"></i><b>${f.n}</b></li>`)}</ul></section>
      <section class="panel"><h2>Sınıfa göre başvuru</h2><ul class="bars">${byYear.map((f) => html`<li><span>${f.y}. sınıf</span><i style="--w:${(f.n / maxY) * 100}%"></i><b>${f.n}</b></li>`)}</ul>
        <p class="muted small">${st.repeat} aday daha önce başvurup reddedilmiş.</p></section></div>
    <section class="panel"><h2>Raporlar</h2><div class="row gap wrap">
      <a class="btn btn-sm btn-ghost" href="/org/${id}/rapor/basvurular.csv">Başvurular (CSV)</a><a class="btn btn-sm btn-ghost" href="/org/${id}/rapor/devam.csv">Devam (CSV)</a>
      <a class="btn btn-sm btn-ghost" href="/org/${id}/rapor/hakedis.csv">Hakediş ve maliyet (CSV)</a><a class="btn btn-sm btn-ghost" href="/org/${id}/rapor/sonuclar.csv">Sonuçlar (CSV)</a>
      <a class="btn btn-sm btn-ghost" href="/org/${id}/rapor/butce.csv">Bütçe (CSV)</a></div></section>`);
});
org.post('/org/:id/asama', (req, res) => {
  const c = ctx(req);
  const phase = v.oneOf(req.body, 'phase', 'Aşama', PHASES.map((p) => p.key));
  q.run('UPDATE events SET phase = ? WHERE id = ?', phase, c.ev.id);
  audit(req.user!.id, 'event.phase', 'event', c.ev.id, { phase });
  back(res, c, '', 'Aşama güncellendi.');
});

/* ---------- Ayarlar (dinamik yapılandırma) ---------- */
org.get('/org/:id/ayarlar', (req, res) => {
  const c = ctx(req); const e = c.ev;
  const dt = (k: string, l: string) => field(l, k, { type: 'datetime-local', value: toLocalInput(e[k]) });
  const opt = JSON.parse(e.optional_fields);
  shell(req, res, c, 'ayarlar', 'Etkinlik ayarları', html`<form method="post" class="stack">${csrfField(req.csrf)}
    <fieldset><legend>Genel</legend><div class="grid2">${field('Ad', 'name', { required: true, value: e.name })}${field('Yıl', 'year', { type: 'number', required: true, value: e.year })}
      ${field('Konum', 'location', { value: e.location })}${field('İletişim', 'contact', { value: e.contact })}
      ${select('Durum', 'status', [['draft', 'Taslak'], ['published', 'Yayında'], ['archived', 'Arşiv']], e.status)}</div>
      ${field('Açıklama', 'description', { textarea: true, value: e.description })}${field('Kurallar', 'rules', { textarea: true, value: e.rules })}</fieldset>
    <fieldset><legend>Takvim</legend><div class="grid2">${dt('app_open', 'Başvuru açılış')}${dt('app_close', 'Başvuru kapanış')}
      ${field('Katılım onayı süresi (saat)', 'confirm_hours', { type: 'number', value: e.confirm_hours })}${dt('training_start', 'Kamp başlangıcı')}
      ${dt('creative_deadline', 'Yaratıcı girdi son tarihi')}${dt('jam_start', 'Jam başlangıcı')}${dt('theme_reveal_at', 'Tema açıklanma zamanı')}${dt('jam_end', 'Teslim son tarihi')}${dt('results_at', 'Sonuç açıklama zamanı')}</div>
      ${field('Yarışma teması (gizli)', 'jam_theme', { value: e.jam_theme, hint: 'Açıklanma zamanına kadar katılımcılar göremez.' })}</fieldset>
    <fieldset><legend>Kontenjan ve öncelik</legend><div class="grid2">
      ${field('Programcı kontenjanı', 'quota_programmer', { type: 'number', value: e.quota_programmer })}${field('Tasarımcı kontenjanı', 'quota_designer', { type: 'number', value: e.quota_designer })}
      ${field('Öncelikli sınıflar', 'priority_years', { value: JSON.parse(e.priority_years).join(','), hint: 'Virgülle: 2,3' })}${field('Öncelikli sınıf bonusu', 'priority_bonus', { type: 'number', value: e.priority_bonus })}
      ${field('Önceki ret bonusu', 'prior_reject_bonus', { type: 'number', value: e.prior_reject_bonus })}${field('Devam eşiği (%)', 'attendance_threshold', { type: 'number', value: e.attendance_threshold })}</div></fieldset>
    <fieldset><legend>Takım kuralları</legend><div class="grid2">${field('Takım sayısı', 'team_count', { type: 'number', value: e.team_count })}
      ${field('Takım başına programcı', 'team_programmers', { type: 'number', value: e.team_programmers })}${field('Takım başına tasarımcı', 'team_designers', { type: 'number', value: e.team_designers })}</div></fieldset>
    <fieldset><legend>Başvuru formu ve yaratıcı girdiler</legend>
      <div class="row gap wrap">${(['github', 'portfolio', 'experience', 'tools', 'motivation'] as const).map((k) => html`<label class="check"><input type="checkbox" name="req_${k}" value="1" ${opt[k] ? raw('checked') : ''}> ${({ github: 'GitHub', portfolio: 'Portfolyo', experience: 'Deneyim', tools: 'Araçlar', motivation: 'Motivasyon' })[k]} zorunlu</label>`)}</div>
      ${field('Yaratıcı girdi yapılandırması (JSON)', 'creative_config', { textarea: true, value: e.creative_config, hint: 'kind: concept | color | sentence; count: adet' })}</fieldset>
    <button class="btn">Ayarları kaydet</button></form>`);
});
org.post('/org/:id/ayarlar', (req, res) => {
  const c = ctx(req); const b = req.body;
  const dt = (k: string, l: string) => v.datetime(b, k, l, false);
  const years = String(b.priority_years ?? '').split(',').map((s) => Number(s.trim())).filter((n) => Number.isInteger(n) && n >= 1 && n <= 6);
  let creative: unknown;
  try { creative = JSON.parse(String(b.creative_config)); } catch { throw badRequest('Yaratıcı girdi yapılandırması geçerli JSON değil.'); }
  if (!Array.isArray(creative) || !creative.every((s: any) => typeof s.kind === 'string' && /^[a-z]{2,20}$/.test(s.kind) && Number.isInteger(s.count) && s.count >= 1 && s.count <= 5 && typeof s.label === 'string'))
    throw badRequest('Yaratıcı girdi: her öğe {kind, label, count(1–5)} olmalı.');
  const d = {
    name: v.str(b, 'name', 'Ad', { max: 120 }), year: v.int(b, 'year', 'Yıl', 2000, 2100), location: v.opt(b, 'location', 'Konum', 200) ?? '', contact: v.opt(b, 'contact', 'İletişim', 200) ?? '',
    status: v.oneOf(b, 'status', 'Durum', ['draft', 'published', 'archived'] as const), description: v.opt(b, 'description', 'Açıklama', 5000) ?? '', rules: v.opt(b, 'rules', 'Kurallar', 5000) ?? '',
    app_open: dt('app_open', 'Başvuru açılış'), app_close: dt('app_close', 'Başvuru kapanış'), confirm_hours: v.int(b, 'confirm_hours', 'Onay süresi', 1, 720),
    training_start: dt('training_start', 'Kamp'), creative_deadline: dt('creative_deadline', 'Yaratıcı girdi'), jam_start: dt('jam_start', 'Jam'),
    theme_reveal_at: dt('theme_reveal_at', 'Tema zamanı'), jam_end: dt('jam_end', 'Teslim'), results_at: dt('results_at', 'Sonuç'), jam_theme: v.opt(b, 'jam_theme', 'Tema', 120),
    quota_programmer: v.int(b, 'quota_programmer', 'Programcı kontenjanı', 0, 1000), quota_designer: v.int(b, 'quota_designer', 'Tasarımcı kontenjanı', 0, 1000),
    priority_years: JSON.stringify(years), priority_bonus: v.num(b, 'priority_bonus', 'Bonus', 0, 50), prior_reject_bonus: v.num(b, 'prior_reject_bonus', 'Bonus', 0, 50),
    attendance_threshold: v.int(b, 'attendance_threshold', 'Devam eşiği', 0, 100), team_count: v.int(b, 'team_count', 'Takım sayısı', 1, 200),
    team_programmers: v.int(b, 'team_programmers', 'Programcı', 0, 20), team_designers: v.int(b, 'team_designers', 'Tasarımcı', 0, 20),
    optional_fields: JSON.stringify(Object.fromEntries(['github', 'portfolio', 'experience', 'tools', 'motivation'].map((k) => [k, b['req_' + k] === '1']))),
    creative_config: JSON.stringify(creative),
  };
  if (d.app_open && d.app_close && d.app_open >= d.app_close) throw badRequest('Başvuru kapanışı açılıştan sonra olmalı.');
  if (d.jam_start && d.jam_end && d.jam_start >= d.jam_end) throw badRequest('Teslim son tarihi jam başlangıcından sonra olmalı.');
  if (d.team_programmers + d.team_designers < 1) throw badRequest('Takım en az bir kişiden oluşmalı.');
  const keys = Object.keys(d);
  q.run(`UPDATE events SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`, ...(Object.values(d) as any[]), c.ev.id);
  audit(req.user!.id, 'event.settings', 'event', c.ev.id);
  back(res, c, 'ayarlar', 'Ayarlar kaydedildi.');
});

/* ---------- Tema sürümleri ---------- */
org.get('/org/:id/tema', (req, res) => {
  const c = ctx(req);
  const versions = q.all('SELECT * FROM event_themes WHERE event_id = ? ORDER BY version DESC', c.ev.id);
  const t = c.theme as any;
  shell(req, res, c, 'tema', 'Görsel tema', html`<p class="muted">Her kayıt yeni bir tema sürümü oluşturur. Eski sürümler korunur; arşiv sayfası etkinliğin son temasını kullanır.</p>
    <form method="post" class="panel stack theme-editor">${csrfField(req.csrf)}<div class="grid2">
      <div class="field"><label for="f_primary_color">Ana renk</label><input type="color" id="f_primary_color" name="primary_color" value="${t.primary_color}"></div>
      <div class="field"><label for="f_accent_color">Vurgu rengi</label><input type="color" id="f_accent_color" name="accent_color" value="${t.accent_color}"></div>
      <div class="field"><label for="f_bg_color">Zemin rengi</label><input type="color" id="f_bg_color" name="bg_color" value="${t.bg_color}"></div>
      ${select('Yazı tipi', 'font', FONTS.map((f) => [f, f]), t.font)}${select('Desen', 'pattern', PATTERNS.map((p) => [p, p]), t.pattern)}
      ${select('Ana sayfa düzeni', 'layout', [['map', 'Bölüm haritası'], ['poster', 'Afiş'], ['grid', 'Izgara']], t.layout)}</div>
      ${field('Slogan', 'tagline', { value: t.tagline, attrs: 'maxlength="140"' })}
      <button class="btn">Yeni sürüm olarak kaydet</button></form>
    <h2>Sürüm geçmişi</h2><ul class="theme-versions">${versions.map((x) => html`<li>
      <span class="swatches"><i style="background:${x.primary_color}"></i><i style="background:${x.accent_color}"></i><i style="background:${x.bg_color}"></i></span>
      <b>v${x.version}</b><span>${x.font}, ${x.layout}</span><small>${fmtDate(x.created_at)}</small>
      ${x.id === c.ev.current_theme_id ? chip('published') : html`<a href="/e/${c.ev.slug}?tema=${x.id}" class="linkbtn">Ön izle</a>
        <form method="post" action="/org/${c.ev.id}/tema/${x.id}/aktif">${csrfField(req.csrf)}<button class="linkbtn">Bunu kullan</button></form>`}</li>`)}</ul>`);
});
org.post('/org/:id/tema', (req, res) => {
  const c = ctx(req); const b = req.body;
  tx(() => {
    const ver = q.get<{ v: number }>('SELECT COALESCE(MAX(version),0)+1 v FROM event_themes WHERE event_id = ?', c.ev.id)!.v;
    const id = q.run('INSERT INTO event_themes(event_id, version, primary_color, accent_color, bg_color, font, layout, pattern, tagline) VALUES (?,?,?,?,?,?,?,?,?)',
      c.ev.id, ver, v.color(b, 'primary_color', 'Ana renk'), v.color(b, 'accent_color', 'Vurgu'), v.color(b, 'bg_color', 'Zemin'),
      v.oneOf(b, 'font', 'Yazı tipi', FONTS), v.oneOf(b, 'layout', 'Düzen', ['map', 'poster', 'grid'] as const), v.oneOf(b, 'pattern', 'Desen', PATTERNS), v.opt(b, 'tagline', 'Slogan', 140) ?? '').id;
    q.run('UPDATE events SET current_theme_id = ? WHERE id = ?', id, c.ev.id);
  });
  back(res, c, 'tema', 'Yeni tema sürümü yayında.');
});
org.post('/org/:id/tema/:tid/aktif', (req, res) => {
  const c = ctx(req);
  const t = q.get('SELECT id FROM event_themes WHERE id = ? AND event_id = ?', intParam(req.params.tid), c.ev.id);
  if (!t) throw notFound();
  q.run('UPDATE events SET current_theme_id = ? WHERE id = ?', t.id, c.ev.id);
  back(res, c, 'tema', 'Tema değiştirildi.');
});

/* ---------- Ekip ve roller ---------- */
org.get('/org/:id/ekip', (req, res) => {
  const c = ctx(req);
  const people = q.all(`SELECT u.id, u.name, u.email, r.role FROM event_roles r JOIN users u ON u.id = r.user_id WHERE r.event_id = ? AND r.role != 'participant' ORDER BY r.role, u.name`, c.ev.id);
  shell(req, res, c, 'ekip', 'Ekip ve yetkiler', html`<form method="post" class="inline-form panel">${csrfField(req.csrf)}
      ${field('Kişinin e-postası', 'email', { type: 'email', required: true })}${field('Ad soyad (yeni hesapsa)', 'name')}
      ${select('Rol', 'role', [['organizer', 'Organizatör'], ['trainer', 'Eğitmen'], ['assistant', 'Yardımcı eğitmen'], ['jury', 'Jüri']])}<button class="btn btn-sm">Rol ver</button></form>
    <p class="muted small">Roller etkinlik bazlıdır: bir kişi bu etkinlikte jüri, başka bir etkinlikte katılımcı olabilir. Yeni hesaplar için aktivasyon e-postası gönderilir.</p>
    <div class="table-wrap"><table><thead><tr><th>Ad</th><th>E-posta</th><th>Rol</th><th></th></tr></thead><tbody>
      ${people.map((p) => html`<tr><td>${p.name}</td><td>${p.email}</td><td>${chip(p.role)}</td><td><form method="post" action="/org/${c.ev.id}/ekip/sil">${csrfField(req.csrf)}<input type="hidden" name="user_id" value="${p.id}"><input type="hidden" name="role" value="${p.role}"><button class="linkbtn" data-confirm="Rol kaldırılsın mı?">Kaldır</button></form></td></tr>`)}</tbody></table></div>`);
});
org.post('/org/:id/ekip', (req, res) => {
  const c = ctx(req);
  const email = v.str(req.body, 'email', 'E-posta', { max: 120, pattern: /^[^\s@]+@[^\s@]+\.[^\s@]+$/ }).toLowerCase();
  const role = v.oneOf(req.body, 'role', 'Rol', ['organizer', 'trainer', 'assistant', 'jury'] as const);
  tx(() => {
    let u = q.get('SELECT id FROM users WHERE email = ?', email);
    if (!u) {
      u = { id: q.run('INSERT INTO users(email, name, must_change_pw) VALUES (?,?,1)', email, v.str(req.body, 'name', 'Ad soyad', { min: 3, max: 120 })).id };
      const tok = randomToken();
      q.run(`INSERT INTO auth_tokens(user_id, purpose, token_hash, expires_at) VALUES (?, 'activate', ?, datetime('now','+72 hours'))`, u.id, sha256(tok));
      enqueueMail(email, `${c.ev.name}: hesabın açıldı`, `${c.ev.name} ekibine ${tr(role)} olarak eklendin. Parolanı belirle: ${config.baseUrl}/aktivasyon/${tok}`);
    }
    q.run('INSERT OR IGNORE INTO event_roles(user_id, event_id, role) VALUES (?,?,?)', u.id, c.ev.id, role);
    notify(u.id, `${c.ev.name}: ${tr(role)} rolü verildi`, '', '/panel');
    audit(req.user!.id, 'role.grant', 'event', c.ev.id, { user: u.id, role });
  });
  back(res, c, 'ekip', 'Rol verildi.');
});
org.post('/org/:id/ekip/sil', (req, res) => {
  const c = ctx(req);
  const uid = v.int(req.body, 'user_id', 'Kişi', 1, 1e9), role = v.oneOf(req.body, 'role', 'Rol', ['organizer', 'trainer', 'assistant', 'jury'] as const);
  if (role === 'organizer' && q.get<{ n: number }>(`SELECT COUNT(*) n FROM event_roles WHERE event_id = ? AND role = 'organizer'`, c.ev.id)!.n <= 1) throw badRequest('Etkinlikte en az bir organizatör kalmalı.');
  q.run('DELETE FROM event_roles WHERE user_id = ? AND event_id = ? AND role = ?', uid, c.ev.id, role);
  audit(req.user!.id, 'role.revoke', 'event', c.ev.id, { user: uid, role });
  back(res, c, 'ekip', 'Rol kaldırıldı.');
});

/* ---------- Başvurular ve seçim ---------- */
org.get('/org/:id/basvurular', (req, res) => {
  const c = ctx(req);
  expireInvitations(c.ev.id);
  const f = { cat: String(req.query.kategori ?? ''), st: String(req.query.durum ?? ''), fac: Number(req.query.fakulte) || 0, yr: Number(req.query.sinif) || 0, s: String(req.query.ara ?? '').toLowerCase().slice(0, 60) };
  const perPage = 25, pageNo = Math.max(1, Number(req.query.sayfa) || 1);
  let rows = ranking(c.ev.id, ['programmer', 'designer'].includes(f.cat) ? f.cat : undefined)
    .filter((a) => (!f.st || a.status === f.st) && (!f.fac || a.faculty_id === f.fac) && (!f.yr || a.grade_year === f.yr) && (!f.s || a.full_name.toLowerCase().includes(f.s) || a.student_no.includes(f.s)));
  const total = rows.length;
  rows = rows.slice((pageNo - 1) * perPage, pageNo * perPage);
  const qs = (p: number) => new URLSearchParams({ ...req.query as Record<string, string>, sayfa: String(p) }).toString();
  shell(req, res, c, 'basvurular', 'Başvurular ve seçim', html`
    <form class="filters" method="get">
      <select name="kategori" aria-label="Kategori"><option value="">Tüm kategoriler</option>${['programmer', 'designer'].map((k) => html`<option value="${k}" ${f.cat === k ? raw('selected') : ''}>${tr(k)}</option>`)}</select>
      <select name="durum" aria-label="Durum"><option value="">Tüm durumlar</option>${['submitted', 'accepted', 'confirmed', 'waitlisted', 'rejected', 'declined', 'expired'].map((k) => html`<option value="${k}" ${f.st === k ? raw('selected') : ''}>${tr(k)}</option>`)}</select>
      <select name="fakulte" aria-label="Fakülte"><option value="">Tüm fakülteler</option>${q.all('SELECT * FROM faculties ORDER BY name').map((x) => html`<option value="${x.id}" ${f.fac === x.id ? raw('selected') : ''}>${x.name}</option>`)}</select>
      <select name="sinif" aria-label="Sınıf"><option value="">Tüm sınıflar</option>${[1, 2, 3, 4, 5, 6].map((y) => html`<option value="${y}" ${f.yr === y ? raw('selected') : ''}>${y}. sınıf</option>`)}</select>
      <input name="ara" value="${f.s}" placeholder="Ad veya numara" aria-label="Ara"><button class="btn btn-sm">Filtrele</button>
      <a class="btn btn-sm btn-ghost" href="/org/${c.ev.id}/rapor/basvurular.csv">Dışa aktar</a></form>
    <p class="muted small">Sıralama: organizatör puanlarının ağırlıklı ortalaması + öncelik bonusları. ${total} sonuç.</p>
    ${rows.length ? html`<div class="table-wrap"><table class="rank"><thead><tr><th>Sıra</th><th>Aday</th><th>Kategori</th><th>Bölüm / sınıf</th><th>GNO</th><th>Puan</th><th>Durum</th><th></th></tr></thead><tbody>
      ${rows.map((a, i) => html`<tr><td class="pix">${(pageNo - 1) * perPage + i + 1}</td>
        <td><b>${a.full_name}</b><small>${a.student_no}${a.prior_rejections ? html` <span class="chip chip-waitlisted">Önceki ret: ${a.prior_rejections}</span>` : ''}${!a.email_verified ? html` <span class="chip chip-failed">Doğrulanmadı</span>` : ''}</small></td>
        <td>${tr(a.category)}</td><td class="bolum"><span title="${a.department}">${a.department}</span><small>${a.grade_year}. sınıf</small></td><td>${a.gpa.toFixed(2)}</td>
        <td class="puan"><b>${a.total}</b>${a.bonus ? html` <span class="puan-bonus" aria-hidden="true" title="Puan ${a.base} + ${a.bonus} bonus, ${a.raters} değerlendirici">+${a.bonus}</span>` : ''}<span class="sr">: ${a.base} puan + ${a.bonus} bonus, ${a.raters} değerlendirici</span></td><td>${chip(a.status)}</td>
        <td><a class="btn btn-sm btn-ghost" href="/org/${c.ev.id}/basvuru/${a.id}">İncele</a></td></tr>`)}</tbody></table></div>
      <nav class="pager" aria-label="Sayfalar">${pageNo > 1 ? html`<a href="?${qs(pageNo - 1)}">Önceki</a>` : ''}<span>Sayfa ${pageNo} / ${Math.max(1, Math.ceil(total / perPage))}</span>${pageNo * perPage < total ? html`<a href="?${qs(pageNo + 1)}">Sonraki</a>` : ''}</nav>` : empty('Bu filtrelerle başvuru bulunamadı.')}
    <form method="post" action="/org/${c.ev.id}/otomatik-secim" class="panel row gap wrap">${csrfField(req.csrf)}<p><b>Otomatik liste</b>: sıralamaya göre kontenjan kadar adayı kabul eder, kalanları yedek listeye alır. Doğrulanmamış başvurular atlanır.</p>
      <button class="btn" data-confirm="Sıralamaya göre asil ve yedek listeler oluşturulsun ve kabul e-postaları gönderilsin mi?">Asil/yedek listeyi oluştur</button></form>`);
});

org.get('/org/:id/basvuru/:aid', ah(async (req, res) => {
  const c = ctx(req);
  const a = ranking(c.ev.id).find((x) => x.id === Number(req.params.aid));
  if (!a) throw notFound();
  const crit = q.all(`SELECT * FROM criteria WHERE event_id = ? AND scope = 'application' ORDER BY weight DESC`, c.ev.id);
  const mine = new Map(q.all('SELECT criterion_id, score FROM application_scores WHERE application_id = ? AND organizer_id = ?', a.id, req.user!.id).map((s) => [s.criterion_id, s.score]));
  // Organizatörlerin notları özeldir: yalnızca kendi notu görünür.
  const note = q.get('SELECT note FROM application_notes WHERE application_id = ? AND organizer_id = ?', a.id, req.user!.id);
  const prev = q.all(`SELECT e.name, e.year, a2.status FROM applications a2 JOIN events e ON e.id = a2.event_id WHERE a2.student_no = ? AND a2.id != ? ORDER BY e.year`, a.student_no, a.id);
  const gh = a.github_stats ? JSON.parse(a.github_stats) : null;
  shell(req, res, c, 'basvurular', a.full_name, html`<a class="back" href="/org/${c.ev.id}/basvurular">Başvurular</a>
    <div class="cols"><section class="panel"><h2>Aday bilgileri</h2><dl class="facts">
      <div><dt>Durum</dt><dd>${chip(a.status)} ${a.manual_reason ? html`<small>Gerekçe: ${a.manual_reason}</small>` : ''}</dd></div>
      <div><dt>Öğrenci no</dt><dd>${a.student_no}</dd></div><div><dt>E-posta</dt><dd>${a.email} ${a.email_verified ? chip('confirmed') : chip('failed')}</dd></div>
      <div><dt>Telefon</dt><dd>${a.phone}</dd></div><div><dt>Fakülte / bölüm</dt><dd>${a.faculty}, ${a.department}</dd></div>
      <div><dt>Sınıf / GNO</dt><dd>${a.grade_year}. sınıf, ${a.gpa.toFixed(2)}</dd></div><div><dt>Kategori</dt><dd>${tr(a.category)}</dd></div>
      <div><dt>Transkript</dt><dd><a href="/dosya/transkript/${a.id}" target="_blank">PDF'i görüntüle</a></dd></div>
      <div><dt>Portfolyo</dt><dd>${a.portfolio ? html`<a href="${a.portfolio}" target="_blank" rel="noopener nofollow">${a.portfolio}</a>` : '—'}</dd></div>
      <div><dt>Araçlar</dt><dd>${a.tools ?? '—'}</dd></div></dl>
      <h3>Deneyim</h3>${para(a.experience ?? '—')}<h3>Motivasyon</h3>${para(a.motivation ?? '—')}
      ${prev.length ? html`<h3>Önceki başvurular</h3><ul>${prev.map((p) => html`<li>${p.name} (${p.year}): ${chip(p.status)}</li>`)}</ul>` : ''}
    </section>
    <aside class="stack"><section class="panel"><h2>GitHub</h2>
      ${a.github ? html`<p><a href="${a.github}" target="_blank" rel="noopener nofollow">${a.github}</a></p>
        ${gh ? html`<dl class="facts"><div><dt>Depo</dt><dd>${gh.repos}</dd></div><div><dt>Yıldız</dt><dd>${gh.stars}</dd></div>
          <div><dt>Diller</dt><dd>${Object.entries(gh.langs).map(([k, n]) => `${k} (${n})`).join(', ') || '—'}</dd></div><div><dt>Son güncelleme</dt><dd>${fmtDate(gh.fetchedAt)}</dd></div></dl>` : ''}
        <form method="post" action="/org/${c.ev.id}/basvuru/${a.id}/github">${csrfField(req.csrf)}<button class="btn btn-sm btn-ghost">GitHub verisini çek</button></form>` : html`<p class="muted">Profil eklenmemiş.</p>`}</section>
    <section class="panel"><h2>Senin puanın</h2><p class="muted small">Toplam: ${a.total} (${a.raters} değerlendirici). Diğer organizatörlerin puanlarını göremezsin.</p>
      <form method="post" action="/org/${c.ev.id}/basvuru/${a.id}/puan" class="stack">${csrfField(req.csrf)}
        ${crit.map((k) => html`<div class="field score"><label for="k${k.id}">${k.name} <small>%${k.weight}</small></label><input type="range" id="k${k.id}" name="k_${k.id}" min="0" max="${k.max_score}" value="${mine.get(k.id) ?? 0}" data-out="ko${k.id}"><output id="ko${k.id}" class="pix">${mine.get(k.id) ?? 0}</output></div>`)}
        ${field('Özel not', 'note', { textarea: true, value: note?.note, attrs: 'maxlength="2000"' })}<button class="btn btn-sm">Puanı kaydet</button></form></section>
    <section class="panel"><h2>Karar</h2><form method="post" action="/org/${c.ev.id}/basvuru/${a.id}/karar" class="stack">${csrfField(req.csrf)}
      ${field('Gerekçe (manuel seçimde zorunlu)', 'reason', { attrs: 'maxlength="300"' })}
      <div class="row gap wrap"><button class="btn" name="karar" value="accept" data-confirm="Aday kabul edilsin, hesabı açılsın ve e-posta gönderilsin mi?">Kabul et</button>
        <button class="btn btn-ghost" name="karar" value="waitlisted">Yedek listeye al</button>
        <button class="btn btn-danger" name="karar" value="rejected" data-confirm="Başvuru reddedilsin mi?">Reddet</button></div></form></section></aside></div>`);
}));
org.post('/org/:id/basvuru/:aid/github', ah(async (req, res) => {
  const c = ctx(req);
  const aid = intParam(req.params.aid);
  if (!q.get('SELECT 1 FROM applications WHERE id = ? AND event_id = ?', aid, c.ev.id)) throw notFound();
  const r = await fetchGithub(aid);
  flash(res, r.ok ? 'ok' : 'info', r.msg);
  res.redirect(`/org/${c.ev.id}/basvuru/${aid}`);
}));
org.post('/org/:id/basvuru/:aid/puan', (req, res) => {
  const c = ctx(req);
  const aid = intParam(req.params.aid);
  if (!q.get('SELECT 1 FROM applications WHERE id = ? AND event_id = ?', aid, c.ev.id)) throw notFound();
  tx(() => {
    for (const k of q.all(`SELECT * FROM criteria WHERE event_id = ? AND scope = 'application'`, c.ev.id)) {
      const s = v.num(req.body, 'k_' + k.id, k.name, 0, k.max_score);
      q.run(`INSERT INTO application_scores(application_id, organizer_id, criterion_id, score) VALUES (?,?,?,?) ON CONFLICT DO UPDATE SET score = excluded.score`, aid, req.user!.id, k.id, s);
    }
    const note = v.opt(req.body, 'note', 'Not', 2000);
    if (note) q.run(`INSERT INTO application_notes(application_id, organizer_id, note) VALUES (?,?,?) ON CONFLICT DO UPDATE SET note = excluded.note`, aid, req.user!.id, note);
  });
  flash(res, 'ok', 'Puanın kaydedildi.');
  res.redirect(`/org/${c.ev.id}/basvuru/${aid}`);
});
org.post('/org/:id/basvuru/:aid/karar', (req, res) => {
  const c = ctx(req);
  const aid = intParam(req.params.aid);
  const a = q.get('SELECT id FROM applications WHERE id = ? AND event_id = ?', aid, c.ev.id);
  if (!a) throw notFound();
  const reason = v.opt(req.body, 'reason', 'Gerekçe', 300) ?? undefined;
  const karar = v.oneOf(req.body, 'karar', 'Karar', ['accept', 'waitlisted', 'rejected'] as const);
  // Manuel seçim: sıralamanın dışında kabul ediliyorsa gerekçe zorunlu
  if (karar === 'accept') {
    const r = ranking(c.ev.id);
    const me = r.find((x) => x.id === aid)!;
    const ahead = r.filter((x) => x.category === me.category && ['submitted', 'waitlisted'].includes(x.status) && x.email_verified && x.total > me.total).length;
    if (ahead > 0 && !reason) throw badRequest(`Bu adayın önünde ${ahead} aday var; sıralama dışı kabul için gerekçe yazın.`);
    acceptApplication(aid, req.user!.id, reason);
  } else setStatus(aid, req.user!.id, karar, reason);
  processOutbox().catch(() => {});
  flash(res, 'ok', 'Karar kaydedildi.');
  res.redirect(`/org/${c.ev.id}/basvuru/${aid}`);
});
org.post('/org/:id/otomatik-secim', (req, res) => {
  const c = ctx(req);
  let acc = 0, wait = 0;
  for (const cat of ['programmer', 'designer'] as const) {
    const quota = cat === 'programmer' ? c.ev.quota_programmer : c.ev.quota_designer;
    const list = ranking(c.ev.id, cat);
    let taken = list.filter((a) => ['accepted', 'confirmed'].includes(a.status)).length;
    for (const a of list.filter((x) => x.status === 'submitted' && x.email_verified)) {
      if (taken < quota) { try { acceptApplication(a.id, req.user!.id, 'Otomatik sıralama'); taken++; acc++; } catch { /* kontenjan doldu */ } }
      else { setStatus(a.id, req.user!.id, 'waitlisted', 'Otomatik sıralama: yedek'); wait++; }
    }
  }
  processOutbox().catch(() => {});
  back(res, c, 'basvurular', `${acc} aday kabul edildi, ${wait} aday yedek listede.`);
});

/* ---------- Kriterler (başvuru + jüri) ---------- */
org.get('/org/:id/kriterler', (req, res) => {
  const c = ctx(req);
  const sect = (scope: string, title: string) => {
    const cr = q.all('SELECT * FROM criteria WHERE event_id = ? AND scope = ? ORDER BY id', c.ev.id, scope);
    const sum = cr.reduce((a, x) => a + x.weight, 0);
    return html`<section class="panel"><h2>${title}</h2><form method="post" action="/org/${c.ev.id}/kriterler/${scope}" class="stack" data-weights>${csrfField(req.csrf)}
      <table class="crit"><thead><tr><th>Kriter</th><th>Ağırlık (%)</th><th>Maks. puan</th></tr></thead><tbody>
      ${[...cr, {}, {}].map((x: any, i) => html`<tr><td><input name="name_${i}" value="${x.name ?? ''}" aria-label="Kriter adı" maxlength="60"></td>
        <td><input type="number" name="weight_${i}" value="${x.weight ?? ''}" aria-label="Ağırlık" step="0.5" min="0" max="100" data-weight></td>
        <td><input type="number" name="max_${i}" value="${x.max_score ?? 10}" aria-label="Maksimum puan" min="1" max="100"></td></tr>`)}</tbody>
      <tfoot><tr><td>Toplam</td><td><output data-weight-sum class="pix">${sum}</output></td><td></td></tr></tfoot></table>
      <p class="muted small">Ağırlıkların toplamı 100 olmalı. Boş satırlar yok sayılır. ${scope === 'jury' ? 'Jüri puanlaması başladıktan sonra kriterler değiştirilemez.' : ''}</p>
      <button class="btn btn-sm">Kriterleri kaydet</button></form></section>`;
  };
  shell(req, res, c, 'kriterler', 'Değerlendirme kriterleri', html`<div class="cols">${sect('application', 'Başvuru değerlendirme')}${sect('jury', 'Jüri değerlendirme')}</div>`);
});
org.post('/org/:id/kriterler/:scope', (req, res) => {
  const c = ctx(req);
  const scope = req.params.scope === 'jury' ? 'jury' : 'application';
  const rows: Array<{ name: string; weight: number; max: number }> = [];
  for (let i = 0; i < 30; i++) {
    const name = String(req.body['name_' + i] ?? '').trim();
    if (!name) continue;
    rows.push({ name: name.slice(0, 60), weight: Number(req.body['weight_' + i]), max: v.int(req.body, 'max_' + i, 'Maks. puan', 1, 100) });
  }
  validateWeights(rows.map((r) => r.weight));
  if (new Set(rows.map((r) => r.name.toLowerCase())).size !== rows.length) throw badRequest('Kriter adları benzersiz olmalı.');
  tx(() => {
    const used = scope === 'jury'
      ? q.get('SELECT 1 FROM jury_scores s JOIN criteria k ON k.id = s.criterion_id WHERE k.event_id = ? LIMIT 1', c.ev.id)
      : q.get('SELECT 1 FROM application_scores s JOIN criteria k ON k.id = s.criterion_id WHERE k.event_id = ? LIMIT 1', c.ev.id);
    if (used && scope === 'jury') throw badRequest('Jüri puanlaması başladı; kriterler artık değiştirilemez.');
    if (used) q.run(`DELETE FROM application_scores WHERE criterion_id IN (SELECT id FROM criteria WHERE event_id = ? AND scope = 'application')`, c.ev.id);
    q.run('DELETE FROM criteria WHERE event_id = ? AND scope = ?', c.ev.id, scope);
    for (const r of rows) q.run('INSERT INTO criteria(event_id, scope, name, weight, max_score) VALUES (?,?,?,?,?)', c.ev.id, scope, r.name, r.weight, r.max);
    audit(req.user!.id, 'criteria.update', 'event', c.ev.id, { scope, rows });
  });
  back(res, c, 'kriterler', 'Kriterler kaydedildi.');
});

/* ---------- Kamp: eğitim planlama, yoklama ---------- */
org.get('/org/:id/egitimler', (req, res) => {
  const c = ctx(req);
  const trs = q.all(`SELECT t.*, (SELECT group_concat(u.name || ' (' || s.role || ')', ', ') FROM training_staff s JOIN users u ON u.id = s.user_id WHERE s.training_id = t.id) staff,
    (SELECT COUNT(*) FROM attendance a WHERE a.training_id = t.id AND a.status IN ('present','late')) here,
    (SELECT ROUND(AVG(rating),1) FROM training_feedback f WHERE f.training_id = t.id) rating FROM trainings t WHERE event_id = ? ORDER BY starts_at`, c.ev.id);
  const staffPool = q.all(`SELECT u.id, u.name, r.role FROM event_roles r JOIN users u ON u.id = r.user_id WHERE r.event_id = ? AND r.role IN ('trainer','assistant') ORDER BY u.name`, c.ev.id);
  const nPart = q.get<{ n: number }>(`SELECT COUNT(*) n FROM event_roles WHERE event_id = ? AND role = 'participant'`, c.ev.id)!.n;
  shell(req, res, c, 'egitimler', 'Kamp programı', html`
    <details class="panel" ${trs.length ? '' : raw('open')}><summary>Yeni eğitim planla</summary><form method="post" class="stack">${csrfField(req.csrf)}<div class="grid2">
      ${field('Başlık', 'title', { required: true, attrs: 'maxlength="120"' })}${field('Konum', 'location', { attrs: 'maxlength="120"' })}
      ${field('Başlangıç', 'starts_at', { type: 'datetime-local', required: true })}${field('Planlanan süre (dk)', 'planned_minutes', { type: 'number', required: true, value: 120 })}</div>
      ${field('Açıklama', 'description', { textarea: true })}
      <div class="row gap wrap">${staffPool.map((s) => html`<label class="check"><input type="checkbox" name="staff" value="${s.id}:${s.role}"> ${s.name} <small>${tr(s.role)}</small></label>`)}</div>
      <button class="btn">Eğitimi ekle</button></form></details>
    <div class="table-wrap"><table><thead><tr><th>Eğitim</th><th>Zaman</th><th>Görevliler</th><th>Katılım</th><th>Puan</th><th>Gerçekleşen süre</th><th></th></tr></thead><tbody>
    ${trs.map((t) => html`<tr><td><b>${t.title}</b><small>${t.location}</small></td><td>${fmtDate(t.starts_at)}<small>${t.planned_minutes} dk planlı</small></td><td><small>${t.staff ?? '—'}</small></td>
      <td>${t.here}/${nPart}</td><td>${t.rating ?? '—'}</td>
      <td>${t.approved_at ? html`<b>${t.actual_minutes} dk</b> ${chip('approved')}` : html`<form method="post" action="/org/${c.ev.id}/egitim/${t.id}/sure" class="row gap">${csrfField(req.csrf)}<input type="number" name="minutes" value="${t.planned_minutes}" min="0" max="1440" aria-label="Gerçekleşen süre" class="w-sm"><button class="btn btn-sm" data-confirm="Süre onaylanınca hakedişler oluşur ve kilitlenir. Onaylıyor musun?">Onayla</button></form>`}</td>
      <td><a class="btn btn-sm btn-ghost" href="/org/${c.ev.id}/egitim/${t.id}/yoklama">Yoklama</a></td></tr>`)}</tbody></table></div>
    ${trs.length ? '' : empty('Henüz eğitim planlanmadı.')}`);
});
org.post('/org/:id/egitimler', (req, res) => {
  const c = ctx(req);
  const staff = ([] as string[]).concat(req.body.staff ?? []);
  tx(() => {
    const id = q.run('INSERT INTO trainings(event_id, title, description, location, starts_at, planned_minutes) VALUES (?,?,?,?,?,?)', c.ev.id,
      v.str(req.body, 'title', 'Başlık', { max: 120 }), v.opt(req.body, 'description', 'Açıklama', 3000) ?? '', v.opt(req.body, 'location', 'Konum', 120) ?? '',
      v.datetime(req.body, 'starts_at', 'Başlangıç')!, v.int(req.body, 'planned_minutes', 'Süre', 15, 720)).id;
    for (const s of staff) {
      const [uid, role] = s.split(':');
      if (!['trainer', 'assistant'].includes(role) || !q.get('SELECT 1 FROM event_roles WHERE user_id = ? AND event_id = ? AND role = ?', Number(uid), c.ev.id, role)) throw badRequest('Görevli bu etkinlikte o role sahip değil.');
      q.run('INSERT INTO training_staff(training_id, user_id, role) VALUES (?,?,?)', id, Number(uid), role);
    }
    for (const p of q.all(`SELECT user_id FROM event_roles WHERE event_id = ? AND role = 'participant'`, c.ev.id)) notify(p.user_id, 'Programa yeni eğitim eklendi', String(req.body.title), `/egitimler/${c.ev.id}`);
  });
  back(res, c, 'egitimler', 'Eğitim eklendi ve katılımcılara bildirildi.');
});
org.post('/org/:id/egitim/:tid/sure', (req, res) => {
  const c = ctx(req);
  const t = q.get('SELECT id FROM trainings WHERE id = ? AND event_id = ?', intParam(req.params.tid), c.ev.id);
  if (!t) throw notFound();
  approveDuration(t.id, v.int(req.body, 'minutes', 'Süre', 0, 1440), req.user!.id);
  back(res, c, 'egitimler', 'Süre onaylandı, hakedişler hesaplandı.');
});
org.get('/org/:id/egitim/:tid/yoklama', ah(async (req, res) => {
  const c = ctx(req);
  const t = q.get('SELECT * FROM trainings WHERE id = ? AND event_id = ?', intParam(req.params.tid), c.ev.id);
  if (!t) throw notFound();
  const tok = qrToken(t.id, 60);
  const svg = await QRCode.toString(`${config.baseUrl}/yoklama?t=${encodeURIComponent(tok)}`, { type: 'svg', margin: 1, color: { dark: '#1b1f3b', light: '#ffffff' } });
  const people = q.all(`SELECT u.id, u.name, a.status, a.method, a.created_at FROM event_roles r JOIN users u ON u.id = r.user_id
    LEFT JOIN attendance a ON a.training_id = ? AND a.user_id = u.id WHERE r.event_id = ? AND r.role = 'participant' ORDER BY u.name`, t.id, c.ev.id);
  const log = q.all(`SELECT l.*, u.name who, p.name person FROM attendance_log l JOIN attendance a ON a.id = l.attendance_id JOIN users u ON u.id = l.by_user JOIN users p ON p.id = a.user_id WHERE a.training_id = ? ORDER BY l.id DESC LIMIT 30`, t.id);
  shell(req, res, c, 'egitimler', `Yoklama: ${t.title}`, html`<a class="back" href="/org/${c.ev.id}/egitimler">Kamp programı</a>
    <div class="cols"><section class="panel qr-panel"><h2>QR yoklama</h2><div class="qr" data-qr-refresh="55">${raw(svg)}</div>
      <p class="muted small">Kod 60 saniye geçerlidir ve sayfa kendini yeniler. Ekran görüntüsüyle paylaşılan eski kodlar reddedilir.</p></section>
    <section class="panel"><h2>Katılımcılar</h2><ul class="att">${people.map((p) => html`<li><b>${p.name}</b>${p.status ? chip(p.status) : html`<span class="chip">Kayıt yok</span>`}<small>${p.method ?? ''}</small>
      <form method="post" action="/org/${c.ev.id}/egitim/${t.id}/yoklama" class="row gap">${csrfField(req.csrf)}<input type="hidden" name="user_id" value="${p.id}">
        <select name="status" aria-label="${p.name} durumu">${['present', 'late', 'excused', 'absent'].map((s) => html`<option value="${s}" ${p.status === s ? raw('selected') : ''}>${tr(s)}</option>`)}</select>
        <input name="reason" placeholder="Gerekçe" aria-label="Gerekçe" maxlength="120" class="w-sm"><button class="btn btn-sm btn-ghost">Kaydet</button></form></li>`)}</ul></section></div>
    <section class="panel"><h2>Değişiklik geçmişi</h2><ul class="log">${log.map((l) => html`<li><small>${fmtDate(l.created_at)}</small> ${l.who}: ${l.person} ${l.old_status ? tr(l.old_status) + ' → ' : ''}${tr(l.new_status)} <i>${l.reason ?? ''}</i></li>`)}</ul></section>`);
}));
org.post('/org/:id/egitim/:tid/yoklama', (req, res) => {
  const c = ctx(req);
  const t = q.get('SELECT id FROM trainings WHERE id = ? AND event_id = ?', intParam(req.params.tid), c.ev.id);
  if (!t) throw notFound();
  const uid = v.int(req.body, 'user_id', 'Kişi', 1, 1e9);
  if (!q.get(`SELECT 1 FROM event_roles WHERE user_id = ? AND event_id = ? AND role = 'participant'`, uid, c.ev.id)) throw badRequest('Kişi bu etkinliğin katılımcısı değil.');
  setAttendance(t.id, uid, String(req.body.status), req.user!.id, v.opt(req.body, 'reason', 'Gerekçe', 120) ?? 'manuel');
  res.redirect(`/org/${c.ev.id}/egitim/${t.id}/yoklama`);
});

/* ---------- Hakediş ---------- */
org.get('/org/:id/hakedis', (req, res) => {
  const c = ctx(req);
  const rates = q.all(`SELECT r.*, u.name, t.title FROM rates r LEFT JOIN users u ON u.id = r.user_id LEFT JOIN trainings t ON t.id = r.training_id WHERE r.event_id = ? ORDER BY r.id DESC`, c.ev.id);
  const pays = q.all(`SELECT p.*, u.name, t.title FROM payouts p JOIN users u ON u.id = p.user_id JOIN trainings t ON t.id = p.training_id WHERE t.event_id = ? ORDER BY u.name, t.starts_at`, c.ev.id);
  const adj = q.all(`SELECT a.*, u.name who FROM payout_adjustments a JOIN users u ON u.id = a.by_user JOIN payouts p ON p.id = a.payout_id JOIN trainings t ON t.id = p.training_id WHERE t.event_id = ? ORDER BY a.id DESC`, c.ev.id);
  const per = new Map<string, { mins: number; amt: number }>();
  for (const p of pays) { const x = per.get(p.name) ?? { mins: 0, amt: 0 }; x.mins += p.minutes; x.amt += p.amount_kurus; per.set(p.name, x); }
  const staff = q.all(`SELECT DISTINCT u.id, u.name FROM event_roles r JOIN users u ON u.id = r.user_id WHERE r.event_id = ? AND r.role IN ('trainer','assistant')`, c.ev.id);
  const trs = q.all('SELECT id, title FROM trainings WHERE event_id = ?', c.ev.id);
  shell(req, res, c, 'hakedis', 'Eğitmen ücretleri ve hakediş', html`
    <div class="hud-row"><div><b>${money(pays.reduce((a, p) => a + p.amount_kurus, 0))}</b><span>toplam eğitim maliyeti</span></div>
      <div><b>${money(pays.filter((p) => p.status === 'paid').reduce((a, p) => a + p.amount_kurus, 0))}</b><span>ödenen</span></div>
      <div><b>${money(pays.filter((p) => p.status !== 'paid').reduce((a, p) => a + p.amount_kurus, 0))}</b><span>ödeme bekleyen</span></div></div>
    <div class="cols"><section class="panel"><h2>Ücret tarifeleri</h2>
      <form method="post" action="/org/${c.ev.id}/tarife" class="stack">${csrfField(req.csrf)}<div class="grid2">
        ${select('Rol', 'role', [['trainer', 'Eğitmen'], ['assistant', 'Yardımcı eğitmen']])}${field('Saatlik ücret (TL)', 'hourly', { type: 'number', required: true, attrs: 'step="0.01" min="0"' })}
        ${select('Kişiye özel (isteğe bağlı)', 'user_id', staff.map((s) => [s.id, s.name]), '', false)}${select('Eğitime özel (isteğe bağlı)', 'training_id', trs.map((t) => [t.id, t.title]), '', false)}</div>
        <button class="btn btn-sm">Tarife ekle</button></form>
      <p class="muted small">En spesifik tarife uygulanır. Tarife değişikliği önceden onaylanmış hakedişleri etkilemez.</p>
      <ul class="log">${rates.map((r) => html`<li><b>${money(r.hourly_kurus)}/saat</b> ${tr(r.role)}${r.name ? `, ${r.name}` : ''}${r.title ? `, ${r.title}` : ''} <small>${fmtDate(r.created_at)}</small></li>`)}</ul></section>
    <section class="panel"><h2>Kişi bazında</h2><ul class="bars">${[...per].map(([n, x]) => html`<li><span>${n}</span><small>${(x.mins / 60).toFixed(1)} saat</small><b>${money(x.amt)}</b></li>`)}</ul></section></div>
    <div class="table-wrap"><table><thead><tr><th>Kişi</th><th>Eğitim</th><th>Süre</th><th>Tarife</th><th>Tutar</th><th>Durum</th><th>İşlem</th></tr></thead><tbody>
    ${pays.map((p) => html`<tr><td>${p.name}<small>${tr(p.role)}</small></td><td>${p.title}</td><td>${p.minutes} dk</td><td>${money(p.hourly_kurus)}</td><td><b>${money(p.amount_kurus)}</b></td><td>${chip(p.status)}${p.paid_at ? html`<small>${fmtDate(p.paid_at, false)}, ${p.payment_note}</small>` : ''}</td>
      <td>${p.status !== 'paid' ? html`<details><summary>İşlem</summary>
        <form method="post" action="/org/${c.ev.id}/hakedis/${p.id}/odendi" class="stack">${csrfField(req.csrf)}<input name="note" placeholder="Ödeme açıklaması" aria-label="Ödeme açıklaması" required maxlength="200"><button class="btn btn-sm">Ödendi işaretle</button></form>
        <form method="post" action="/org/${c.ev.id}/hakedis/${p.id}/duzelt" class="stack">${csrfField(req.csrf)}<input type="number" name="minutes" value="${p.minutes}" aria-label="Düzeltilmiş süre" min="0" max="1440"><input name="reason" placeholder="Düzeltme gerekçesi" aria-label="Gerekçe" required maxlength="300"><button class="btn btn-sm btn-ghost">Süreyi düzelt</button></form></details>` : ''}</td></tr>`)}</tbody></table></div>
    ${adj.length ? html`<section class="panel"><h2>Düzeltme kayıtları</h2><ul class="log">${adj.map((a) => html`<li><small>${fmtDate(a.created_at)}</small> ${a.who}: ${a.old_minutes} → ${a.new_minutes} dk (${money(a.old_amount)} → ${money(a.new_amount)}) <i>${a.reason}</i></li>`)}</ul></section>` : ''}`);
});
org.post('/org/:id/tarife', (req, res) => {
  const c = ctx(req);
  const uid = req.body.user_id ? Number(req.body.user_id) : null, tid = req.body.training_id ? Number(req.body.training_id) : null;
  if (tid && !q.get('SELECT 1 FROM trainings WHERE id = ? AND event_id = ?', tid, c.ev.id)) throw badRequest('Eğitim bu etkinliğe ait değil.');
  q.run('INSERT INTO rates(event_id, role, user_id, training_id, hourly_kurus) VALUES (?,?,?,?,?)', c.ev.id, v.oneOf(req.body, 'role', 'Rol', ['trainer', 'assistant'] as const), uid, tid, Math.round(v.num(req.body, 'hourly', 'Ücret', 0, 1e6) * 100));
  audit(req.user!.id, 'rate.create', 'event', c.ev.id);
  back(res, c, 'hakedis', 'Tarife eklendi.');
});
const payoutOf = (c: Ctx, id: number) => { const p = q.get('SELECT p.id FROM payouts p JOIN trainings t ON t.id = p.training_id WHERE p.id = ? AND t.event_id = ?', id, c.ev.id); if (!p) throw notFound(); return p.id; };
org.post('/org/:id/hakedis/:pid/odendi', (req, res) => { const c = ctx(req); markPaid(payoutOf(c, intParam(req.params.pid)), v.str(req.body, 'note', 'Açıklama', { max: 200 }), req.user!.id); back(res, c, 'hakedis', 'Ödeme kaydedildi.'); });
org.post('/org/:id/hakedis/:pid/duzelt', (req, res) => { const c = ctx(req); adjustPayout(payoutOf(c, intParam(req.params.pid)), v.int(req.body, 'minutes', 'Süre', 0, 1440), String(req.body.reason ?? ''), req.user!.id); back(res, c, 'hakedis', 'Düzeltme kaydedildi.'); });

/* ---------- Takımlar ---------- */
org.get('/org/:id/takimlar', (req, res) => {
  const c = ctx(req);
  const seed = Number(req.query.seed) || Math.floor(Math.random() * 1e9);
  const parts = confirmedParticipants(c.ev.id);
  let plan: ReturnType<typeof planTeams> | null = null, err = '';
  try { plan = planTeams(parts, { teamCount: c.ev.team_count, programmers: c.ev.team_programmers, designers: c.ev.team_designers }, seed); } catch (e) { err = (e as Error).message; }
  const teams = q.all(`SELECT t.*, (SELECT group_concat(u.name || '|' || u.id || '|' || tm.category, ';') FROM team_members tm JOIN users u ON u.id = tm.user_id WHERE tm.team_id = t.id) mem FROM teams t WHERE event_id = ?`, c.ev.id);
  const gens = q.all('SELECT g.*, u.name FROM team_generations g JOIN users u ON u.id = g.by_user WHERE event_id = ? ORDER BY id DESC LIMIT 10', c.ev.id);
  const changes = q.all('SELECT x.*, u.name FROM team_changes x JOIN users u ON u.id = x.by_user WHERE event_id = ? ORDER BY id DESC LIMIT 20', c.ev.id);
  shell(req, res, c, 'takimlar', 'Takım oluşturma', html`
    <p class="muted">Kural: ${c.ev.team_count} takım, her takımda en az ${c.ev.team_programmers} programcı ve ${c.ev.team_designers} tasarımcı. Onaylı katılımcı: ${parts.filter((p) => p.category === 'programmer').length} programcı, ${parts.filter((p) => p.category === 'designer').length} tasarımcı.</p>
    <section class="panel"><div class="row between wrap"><h2>Ön izleme <small class="muted">seed ${seed}</small></h2>
      <div class="row gap"><a class="btn btn-sm btn-ghost" href="?seed=${Math.floor(Math.random() * 1e9)}">Yeniden karıştır</a>
      ${plan ? html`<form method="post">${csrfField(req.csrf)}<input type="hidden" name="seed" value="${seed}"><button class="btn btn-sm" data-confirm="${teams.length ? 'Mevcut takımlar silinip bu dağılım uygulanacak. Emin misin?' : 'Bu dağılım uygulansın mı?'}">Bu dağılımı uygula</button></form>` : ''}</div></div>
      ${err ? html`<p class="flash flash-err">${err}</p>` : html`<div class="teamgrid">${plan!.map((t) => html`<div class="tcard"><b>${t.name}</b><ul>${t.members.map((m) => html`<li>${m.name} <small>${tr(m.category)}</small></li>`)}</ul></div>`)}</div>`}</section>
    ${teams.length ? html`<h2>Mevcut takımlar</h2><div class="teamgrid">${teams.map((t) => html`<div class="tcard" style="--team:${t.color}"><b><a href="/takim/${t.id}">${t.name}</a></b><ul>
      ${(t.mem ?? '').split(';').filter(Boolean).map((m: string) => { const [n, id, cat] = m.split('|'); return html`<li>${n} <small>${tr(cat)}</small>
        <form method="post" action="/org/${c.ev.id}/takim-degistir" class="row gap">${csrfField(req.csrf)}<input type="hidden" name="user_id" value="${id}">
          <select name="to" aria-label="Hedef takım"><option value="0">Etkinlikten ayrıldı</option>${teams.filter((x) => x.id !== t.id).map((x) => html`<option value="${x.id}">${x.name}</option>`)}</select>
          <input name="reason" placeholder="Gerekçe" aria-label="Gerekçe" required minlength="5" class="w-sm"><button class="linkbtn">Taşı</button></form></li>`; })}</ul></div>`)}</div>` : ''}
    <div class="cols"><section class="panel"><h2>Oluşturma geçmişi</h2><ul class="log">${gens.map((g) => html`<li><small>${fmtDate(g.created_at)}</small> ${g.name}, seed ${g.seed}</li>`)}</ul></section>
      <section class="panel"><h2>Manuel değişiklikler</h2><ul class="log">${changes.map((x) => html`<li><small>${fmtDate(x.created_at)}</small> ${x.name}: <i>${x.reason}</i></li>`)}</ul></section></div>`);
});
org.post('/org/:id/takimlar', (req, res) => { const c = ctx(req); applyPlan(c.ev.id, req.user!.id, v.int(req.body, 'seed', 'Seed', 0, 2 ** 31)); back(res, c, 'takimlar', 'Takımlar oluşturuldu ve üyelere bildirildi.'); });
org.post('/org/:id/takim-degistir', (req, res) => {
  const c = ctx(req);
  const to = Number(req.body.to) || null;
  moveMember(c.ev.id, req.user!.id, v.int(req.body, 'user_id', 'Kişi', 1, 1e9), to, String(req.body.reason ?? '').trim());
  back(res, c, 'takimlar', 'Takım değişikliği kaydedildi.');
});

/* ---------- Jam izleme ---------- */
org.get('/org/:id/jam', (req, res) => {
  const c = ctx(req);
  const teams = q.all(`SELECT t.id, t.name, t.color, t.repo_url, g.id gid, g.title, g.final_version_id, g.published,
    (SELECT COUNT(*) FROM game_versions v WHERE v.game_id = g.id) versions, (SELECT MAX(created_at) FROM game_versions v WHERE v.game_id = g.id) last,
    (SELECT COUNT(*) FROM team_tasks x WHERE x.team_id = t.id AND x.status = 'done') done, (SELECT COUNT(*) FROM team_tasks x WHERE x.team_id = t.id) tasks,
    (SELECT COUNT(*) FROM devlogs d WHERE d.team_id = t.id) logs FROM teams t LEFT JOIN games g ON g.team_id = t.id WHERE t.event_id = ? ORDER BY t.name`, c.ev.id);
  const tickets = q.all(`SELECT s.*, t.name team, u.name FROM support_tickets s JOIN teams t ON t.id = s.team_id JOIN users u ON u.id = s.user_id WHERE s.event_id = ? AND s.status != 'resolved' ORDER BY s.id`, c.ev.id);
  shell(req, res, c, 'jam', 'Game Jam izleme', html`<p><a class="btn btn-sm" href="/org/${c.ev.id}/canli" target="_blank" rel="noopener">Salon ekranını aç</a> <small class="muted">Projeksiyon için tam ekran canlı yayın: geri sayım, tema, takımlar, son devloglar.</small></p>
    <div class="row gap wrap">${countdown(c.ev.theme_reveal_at, 'Tema açıklanma')}${countdown(c.ev.jam_end, 'Teslim son tarihi')}</div>
    <form method="post" action="/org/${c.ev.id}/sure-uzat" class="row gap">${csrfField(req.csrf)}<label for="ext">Süre uzat (dk)</label><input id="ext" type="number" name="minutes" min="5" max="1440" value="60" class="w-sm"><button class="btn btn-sm btn-ghost" data-confirm="Teslim süresi uzatılsın ve tüm katılımcılara bildirilsin mi?">Uzat</button></form>
    <div class="table-wrap"><table><thead><tr><th>Takım</th><th>Oyun</th><th>Görev</th><th>Devlog</th><th>Sürüm</th><th>Final</th><th>Yayın</th></tr></thead><tbody>
    ${teams.map((t) => html`<tr><td><a href="/takim/${t.id}" style="color:${t.color}"><b>${t.name}</b></a>${t.repo_url ? html`<small><a href="${t.repo_url}" target="_blank" rel="noopener nofollow">depo</a></small>` : ''}</td>
      <td>${t.gid ? html`<a href="/oyun/${t.gid}">${t.title}</a>` : html`<span class="muted">—</span>`}</td><td>${meter(t.done, t.tasks || 1, 'Görev')}</td><td>${t.logs}</td>
      <td>${t.versions}<small>${t.last ? fmtDate(t.last) : ''}</small></td><td>${t.final_version_id ? chip('confirmed') : chip('pending')}</td>
      <td>${t.gid && t.final_version_id ? html`<form method="post" action="/org/${c.ev.id}/oyun/${t.gid}/yayin">${csrfField(req.csrf)}<button class="btn btn-sm ${t.published ? 'btn-ghost' : ''}">${t.published ? 'Yayından kaldır' : 'Onayla ve yayınla'}</button></form>` : '—'}</td></tr>`)}</tbody></table></div>
    <h2>Açık destek talepleri</h2>${tickets.length ? html`<ul class="tickets">${tickets.map((s) => html`<li>${chip(s.status)}<b>${s.team}</b><span>${s.body}</span><small>${s.name}, ${fmtDate(s.created_at)}</small></li>`)}</ul>` : empty('Açık destek talebi yok.')}`);
});
/* Salon ekranı: projeksiyonda gösterilecek tam ekran canlı yayın. Dakikada bir kendini yeniler. */
org.get('/org/:id/canli', (req, res) => {
  const c = ctx(req);
  const ev = c.ev;
  const now = new Date();
  const themeOpen = ev.theme_reveal_at && ev.jam_theme && new Date(ev.theme_reveal_at) <= now;
  const target = ev.jam_end && new Date(ev.jam_end) > now ? [ev.jam_end, 'Teslime kalan'] : ev.jam_start && new Date(ev.jam_start) > now ? [ev.jam_start, 'Jamin başlamasına'] : [null, ''];
  const teams = q.all(`SELECT t.name, t.color, t.motto, g.title, g.final_version_id,
      (SELECT COUNT(*) FROM game_versions v WHERE v.game_id = g.id) versions,
      (SELECT COUNT(*) FROM team_tasks x WHERE x.team_id = t.id AND x.status = 'done') done, (SELECT COUNT(*) FROM team_tasks x WHERE x.team_id = t.id) tasks
    FROM teams t LEFT JOIN games g ON g.team_id = t.id WHERE t.event_id = ? ORDER BY t.name`, ev.id);
  const logs = q.all(`SELECT d.body, d.created_at, t.name team, t.color FROM devlogs d JOIN teams t ON t.id = d.team_id WHERE t.event_id = ? ORDER BY d.id DESC LIMIT 6`, ev.id);
  const submitted = teams.filter((t) => t.final_version_id).length;
  page(req, res, ev.name + ' canlı', html`<div class="live" data-autorefresh="60">
    <header class="live-head"><p class="live-on"><i aria-hidden="true"></i>Canlı</p><h1>${ev.name}</h1>
      ${themeOpen ? html`<div class="theme-reveal open live-theme"><span>Tema</span><strong>${ev.jam_theme}</strong></div>` : html`<div class="theme-reveal sealed live-theme"><span>Tema</span><strong>???</strong></div>`}</header>
    <div class="live-clock">${target[0] ? countdown(target[0], String(target[1])) : html`<div class="countdown"><span class="cd-label">Durum</span><span class="cd-val">SÜRE DOLDU</span></div>`}
      <div class="live-sub"><b>${submitted}/${teams.length}</b><span>takım final sürümünü teslim etti</span></div></div>
    <div class="live-grid"><section><h2>Takımlar</h2><ul class="live-teams">${teams.map((t) => html`<li style="--team:${t.color}">
        <b>${t.name}</b><span>${t.title ?? 'Oyun adı henüz yok'}</span>${meter(t.done, t.tasks || 1, t.name + ' görev ilerlemesi')}
        <small>${t.final_version_id ? '✓ Teslim edildi' : t.versions ? `${t.versions} sürüm yüklendi` : 'Henüz sürüm yok'}</small></li>`)}</ul></section>
      <section><h2>Son devloglar</h2>${logs.length ? html`<ul class="live-logs">${logs.map((l) => html`<li style="--team:${l.color}"><b>${l.team}</b><p>${l.body}</p><small>${fmtDate(l.created_at)}</small></li>`)}</ul>` : empty('Henüz devlog paylaşılmadı.')}</section></div>
  </div>`, { theme: c.theme, bodyClass: 'bigscreen' });
});

org.post('/org/:id/sure-uzat', (req, res) => {
  const c = ctx(req);
  if (!c.ev.jam_end) throw badRequest('Önce teslim son tarihini ayarlayın.');
  const mins = v.int(req.body, 'minutes', 'Süre', 5, 1440);
  const nd = new Date(new Date(c.ev.jam_end).getTime() + mins * 60_000).toISOString();
  q.run('UPDATE events SET jam_end = ? WHERE id = ?', nd, c.ev.id);
  for (const p of q.all(`SELECT user_id FROM event_roles WHERE event_id = ? AND role = 'participant'`, c.ev.id)) notify(p.user_id, `Teslim süresi ${mins} dakika uzatıldı`, `Yeni son tarih: ${fmtDate(nd)}`);
  audit(req.user!.id, 'jam.extend', 'event', c.ev.id, { mins });
  back(res, c, 'jam', 'Süre uzatıldı.');
});
org.post('/org/:id/oyun/:gid/yayin', (req, res) => {
  const c = ctx(req);
  const g = q.get('SELECT id, published, final_version_id FROM games WHERE id = ? AND event_id = ?', intParam(req.params.gid), c.ev.id);
  if (!g) throw notFound();
  if (!g.final_version_id) throw badRequest('Final sürümü olmayan oyun yayınlanamaz.');
  q.run('UPDATE games SET published = ? WHERE id = ?', g.published ? 0 : 1, g.id);
  audit(req.user!.id, g.published ? 'game.unpublish' : 'game.publish', 'game', g.id);
  back(res, c, 'jam', g.published ? 'Oyun yayından kaldırıldı.' : 'Oyun yayınlandı.');
});

/* ---------- Jüri ilerlemesi, sonuç, ödüller ---------- */
org.get('/org/:id/juri', (req, res) => {
  const c = ctx(req);
  const juries = q.all(`SELECT u.id, u.name, (SELECT COUNT(*) FROM jury_reviews r JOIN games g ON g.id = r.game_id WHERE r.jury_id = u.id AND g.event_id = ? AND r.status = 'submitted') done
    FROM event_roles er JOIN users u ON u.id = er.user_id WHERE er.event_id = ? AND er.role = 'jury'`, c.ev.id, c.ev.id);
  const nGames = q.get<{ n: number }>('SELECT COUNT(*) n FROM games WHERE event_id = ? AND final_version_id IS NOT NULL', c.ev.id)!.n;
  const res_ = results(c.ev.id);
  const awards = q.all('SELECT a.*, g.title FROM awards a LEFT JOIN games g ON g.id = a.game_id WHERE a.event_id = ? ORDER BY rank, id', c.ev.id);
  const games = q.all('SELECT id, title FROM games WHERE event_id = ?', c.ev.id);
  shell(req, res, c, 'juri', 'Jüri ve sonuçlar', html`
    <p class="muted">Sonuçlar ${fmtDate(c.ev.results_at)} tarihinde herkese açılır. O zamana kadar yalnızca organizatörler görür. ${countdown(c.ev.results_at, 'Açıklanmaya kalan')}</p>
    <section class="panel"><h2>Jüri ilerlemesi</h2><ul class="bars">${juries.map((j) => html`<li><span>${j.name}</span>${meter(j.done, nGames || 1, j.name)}<b>${j.done}/${nGames}</b></li>`)}</ul>
      ${juries.some((j) => j.done < nGames) ? html`<p class="warn-text small">Eksik değerlendirmeler var.</p><form method="post" action="/org/${c.ev.id}/juri-hatirlat">${csrfField(req.csrf)}<button class="btn btn-sm btn-ghost">Eksik jürilere hatırlatma gönder</button></form>` : ''}</section>
    <section class="panel"><h2>Sıralama</h2><p class="muted small">Yalnızca onaylanmış değerlendirmeler sayılır. Eşitlikte sırasıyla: en ağır kriter, halk oyu, erken teslim.</p>
      <ol class="ranklist">${res_.map((r) => html`<li><span class="pix">${r.rank}</span><a href="/oyun/${r.game_id}">${r.title}</a><small>${r.team}, ${r.reviews} jüri, ${r.votes} halk oyu</small><b>${r.score}</b></li>`)}</ol></section>
    <section class="panel"><h2>Ödül kategorileri</h2>
      <form method="post" action="/org/${c.ev.id}/odul" class="inline-form">${csrfField(req.csrf)}${field('Ödül adı', 'name', { required: true, attrs: 'maxlength="60"' })}
        ${select('Oyun', 'game_id', games.map((g) => [g.id, g.title]))}${field('Sıra', 'rank', { type: 'number', value: 1 })}<button class="btn btn-sm">Ödül ver</button></form>
      <div class="row gap wrap"><form method="post" action="/org/${c.ev.id}/odul-otomatik">${csrfField(req.csrf)}<button class="btn btn-sm btn-ghost">İlk 3 ve halkın favorisini otomatik ata</button></form></div>
      <ul class="awards">${awards.map((a) => html`<li><b>${a.name}</b> ${a.title ?? '—'}</li>`)}</ul></section>`);
});
org.post('/org/:id/juri-hatirlat', (req, res) => {
  const c = ctx(req);
  for (const j of q.all(`SELECT user_id FROM event_roles WHERE event_id = ? AND role = 'jury'`, c.ev.id)) notify(j.user_id, 'Jüri değerlendirmesi hatırlatması', 'Onay bekleyen değerlendirmelerin var.', `/juri/${c.ev.id}`);
  back(res, c, 'juri', 'Hatırlatma gönderildi.');
});
org.post('/org/:id/odul', (req, res) => {
  const c = ctx(req);
  const gid = v.int(req.body, 'game_id', 'Oyun', 1, 1e9);
  if (!q.get('SELECT 1 FROM games WHERE id = ? AND event_id = ?', gid, c.ev.id)) throw badRequest('Oyun bu etkinliğe ait değil.');
  q.run('INSERT INTO awards(event_id, name, game_id, rank) VALUES (?,?,?,?) ON CONFLICT(event_id, name) DO UPDATE SET game_id = excluded.game_id, rank = excluded.rank', c.ev.id, v.str(req.body, 'name', 'Ödül', { max: 60 }), gid, v.int(req.body, 'rank', 'Sıra', 1, 100));
  back(res, c, 'juri', 'Ödül kaydedildi.');
});
org.post('/org/:id/odul-otomatik', (req, res) => {
  const c = ctx(req);
  const r = results(c.ev.id);
  tx(() => {
    ['Birincilik', 'İkincilik', 'Üçüncülük'].forEach((n, i) => r[i] && q.run('INSERT INTO awards(event_id, name, game_id, rank) VALUES (?,?,?,?) ON CONFLICT(event_id, name) DO UPDATE SET game_id = excluded.game_id', c.ev.id, n, r[i].game_id, i + 1));
    const fav = q.get('SELECT game_id FROM votes WHERE event_id = ? GROUP BY game_id ORDER BY COUNT(*) DESC, MIN(id) LIMIT 1', c.ev.id);
    if (fav) q.run('INSERT INTO awards(event_id, name, game_id, rank) VALUES (?,?,?,4) ON CONFLICT(event_id, name) DO UPDATE SET game_id = excluded.game_id', c.ev.id, 'Halkın Favorisi', fav.game_id);
  });
  back(res, c, 'juri', 'Ödüller atandı.');
});

/* ---------- Duyurular ---------- */
org.get('/org/:id/duyurular', (req, res) => {
  const c = ctx(req);
  const rows = q.all('SELECT * FROM announcements WHERE event_id = ? ORDER BY publish_at DESC', c.ev.id);
  shell(req, res, c, 'duyurular', 'Duyurular ve bildirimler', html`<form method="post" class="panel stack">${csrfField(req.csrf)}<div class="grid2">
      ${field('Başlık', 'title', { required: true, attrs: 'maxlength="120"' })}${select('Hedef kitle', 'audience', [['all', 'Herkes'], ['participant', 'Katılımcılar'], ['trainer', 'Eğitmenler'], ['assistant', 'Yardımcı eğitmenler'], ['jury', 'Jüri'], ['organizer', 'Organizatörler']], 'all')}
      ${field('Yayın zamanı (boşsa hemen)', 'publish_at', { type: 'datetime-local' })}<label class="check"><input type="checkbox" name="email" value="1"> E-posta olarak da gönder</label></div>
      ${field('Metin', 'body', { textarea: true, required: true, attrs: 'maxlength="5000"' })}<button class="btn">Duyuruyu kaydet</button></form>
    <ul class="anns">${rows.map((a) => html`<li><b>${a.title}</b><small>${tr(a.audience === 'all' ? 'Herkes' : a.audience)}, ${new Date(a.publish_at) > new Date() ? 'planlandı: ' : ''}${fmtDate(a.publish_at)}</small>${para(a.body)}</li>`)}</ul>`);
});
org.post('/org/:id/duyurular', (req, res) => {
  const c = ctx(req);
  const audience = v.oneOf(req.body, 'audience', 'Kitle', ['all', 'participant', 'trainer', 'assistant', 'jury', 'organizer'] as const);
  const at = v.datetime(req.body, 'publish_at', 'Yayın zamanı', false) ?? new Date().toISOString();
  const title = v.str(req.body, 'title', 'Başlık', { max: 120 }), body = v.str(req.body, 'body', 'Metin', { max: 5000 });
  tx(() => {
    q.run('INSERT INTO announcements(event_id, audience, title, body, publish_at, created_by) VALUES (?,?,?,?,?,?)', c.ev.id, audience, title, body, at, req.user!.id);
    const users = q.all(`SELECT DISTINCT u.id, u.email FROM event_roles r JOIN users u ON u.id = r.user_id WHERE r.event_id = ? ${audience === 'all' ? '' : 'AND r.role = ?'}`, ...(audience === 'all' ? [c.ev.id] : [c.ev.id, audience]));
    if (new Date(at) <= new Date()) for (const u of users) notify(u.id, title, body.slice(0, 140), '/panel');
    if (req.body.email === '1') for (const u of users) enqueueMail(u.email, `${c.ev.name}: ${title}`, body);
  });
  back(res, c, 'duyurular', 'Duyuru kaydedildi.');
});

/* ---------- Bütçe, sponsor, görev dağılımı ---------- */
org.get('/org/:id/butce', (req, res) => {
  const c = ctx(req);
  const sp = q.all('SELECT * FROM sponsors WHERE event_id = ? ORDER BY cash_kurus DESC', c.ev.id);
  const items = q.all('SELECT * FROM budget_items WHERE event_id = ? ORDER BY id DESC', c.ev.id);
  const tasks = q.all('SELECT o.*, u.name FROM org_tasks o LEFT JOIN users u ON u.id = o.assignee WHERE event_id = ? ORDER BY status, id', c.ev.id);
  const orgs = q.all(`SELECT u.id, u.name FROM event_roles r JOIN users u ON u.id = r.user_id WHERE r.event_id = ? AND r.role = 'organizer'`, c.ev.id);
  const trainerCost = q.get<{ s: number }>('SELECT COALESCE(SUM(p.amount_kurus),0) s FROM payouts p JOIN trainings t ON t.id = p.training_id WHERE t.event_id = ?', c.ev.id)!.s;
  const inc = items.filter((i) => i.kind === 'income').reduce((a, i) => a + i.amount_kurus, 0) + sp.reduce((a, s) => a + s.cash_kurus, 0);
  const exp = items.filter((i) => i.kind === 'expense').reduce((a, i) => a + i.amount_kurus, 0) + trainerCost;
  const cats = new Map<string, number>(); for (const i of items.filter((x) => x.kind === 'expense')) cats.set(i.category, (cats.get(i.category) ?? 0) + i.amount_kurus);
  cats.set('Eğitmen ücretleri', trainerCost);
  const maxC = Math.max(1, ...cats.values());
  shell(req, res, c, 'butce', 'Bütçe, sponsorlar ve görevler', html`
    <div class="hud-row"><div><b>${money(inc)}</b><span>gelir (sponsor dahil)</span></div><div><b>${money(exp)}</b><span>gider (eğitmen dahil)</span></div><div><b class="${inc - exp < 0 ? 'neg' : ''}">${money(inc - exp)}</b><span>bakiye</span></div></div>
    <div class="cols"><section class="panel"><h2>Gider kategorileri</h2><ul class="bars">${[...cats].map(([k, n]) => html`<li><span>${k}</span><i style="--w:${(n / maxC) * 100}%"></i><b>${money(n)}</b></li>`)}</ul>
      <form method="post" action="/org/${c.ev.id}/butce" class="inline-form">${csrfField(req.csrf)}${select('Tür', 'kind', [['expense', 'Gider'], ['income', 'Gelir']], 'expense')}
        ${field('Kategori', 'category', { required: true, attrs: 'list="cats" maxlength="40"' })}<datalist id="cats"><option>Yemek ve ikram</option><option>Ekipman</option><option>Mekân</option><option>Baskı</option><option>Ödül</option></datalist>
        ${field('Tutar (TL)', 'amount', { type: 'number', required: true, attrs: 'step="0.01" min="0"' })}${field('Not', 'note', { attrs: 'maxlength="120"' })}<button class="btn btn-sm">Ekle</button></form>
      <ul class="log">${items.map((i) => html`<li>${i.kind === 'income' ? '+' : '−'} <b>${money(i.amount_kurus)}</b> ${i.category} <small>${i.note}</small></li>`)}</ul></section>
    <section class="panel"><h2>Sponsorlar</h2><form method="post" action="/org/${c.ev.id}/sponsor" class="stack">${csrfField(req.csrf)}<div class="grid2">
      ${field('Ad', 'name', { required: true, attrs: 'maxlength="80"' })}${field('Web sitesi', 'url', { type: 'url' })}${select('Kategori', 'tier', [['ana sponsor', 'Ana sponsor'], ['altın', 'Altın'], ['destekçi', 'Destekçi']], 'destekçi')}
      ${field('Nakdi destek (TL)', 'cash', { type: 'number', value: 0, attrs: 'step="0.01" min="0"' })}</div>${field('Ayni destek', 'in_kind', { attrs: 'maxlength="200" placeholder="ör. 10 bilgisayar, kahve"' })}<button class="btn btn-sm">Sponsor ekle</button></form>
      <ul class="sponsors">${sp.map((s) => html`<li><b>${s.name}</b><small>${s.tier}, ${money(s.cash_kurus)}${s.in_kind ? ` + ${s.in_kind}` : ''}</small></li>`)}</ul></section></div>
    <section class="panel"><h2>Organizatör görevleri</h2><form method="post" action="/org/${c.ev.id}/gorev" class="row gap">${csrfField(req.csrf)}<input name="title" aria-label="Görev" placeholder="ör. Salon rezervasyonu" required maxlength="120">
      <select name="assignee" aria-label="Sorumlu"><option value="">Sorumlu yok</option>${orgs.map((o) => html`<option value="${o.id}">${o.name}</option>`)}</select><button class="btn btn-sm">Ekle</button></form>
      <ul class="log">${tasks.map((t) => html`<li>${chip(t.status)} <b>${t.title}</b> <small>${t.name ?? ''}</small> <form method="post" action="/org/${c.ev.id}/gorev/${t.id}" class="inline">${csrfField(req.csrf)}${['todo', 'doing', 'done'].filter((s) => s !== t.status).map((s) => html`<button class="linkbtn" name="status" value="${s}">${tr(s)}</button>`)}</form></li>`)}</ul></section>`);
});
org.post('/org/:id/butce', (req, res) => { const c = ctx(req); q.run('INSERT INTO budget_items(event_id, kind, category, amount_kurus, note) VALUES (?,?,?,?,?)', c.ev.id, v.oneOf(req.body, 'kind', 'Tür', ['income', 'expense'] as const), v.str(req.body, 'category', 'Kategori', { max: 40 }), Math.round(v.num(req.body, 'amount', 'Tutar', 0, 1e9) * 100), v.opt(req.body, 'note', 'Not', 120) ?? ''); back(res, c, 'butce', 'Kayıt eklendi.'); });
org.post('/org/:id/sponsor', (req, res) => { const c = ctx(req); q.run('INSERT INTO sponsors(event_id, name, url, tier, cash_kurus, in_kind) VALUES (?,?,?,?,?,?)', c.ev.id, v.str(req.body, 'name', 'Ad', { max: 80 }), v.url(req.body, 'url', 'Web sitesi'), v.oneOf(req.body, 'tier', 'Kategori', ['ana sponsor', 'altın', 'destekçi'] as const), Math.round(v.num(req.body, 'cash', 'Nakdi', 0, 1e9) * 100), v.opt(req.body, 'in_kind', 'Ayni', 200) ?? ''); back(res, c, 'butce', 'Sponsor eklendi.'); });
org.post('/org/:id/gorev', (req, res) => { const c = ctx(req); const a = Number(req.body.assignee) || null; if (a && !q.get(`SELECT 1 FROM event_roles WHERE user_id = ? AND event_id = ? AND role='organizer'`, a, c.ev.id)) throw badRequest('Sorumlu bir organizatör olmalı.'); q.run('INSERT INTO org_tasks(event_id, title, assignee) VALUES (?,?,?)', c.ev.id, v.str(req.body, 'title', 'Görev', { max: 120 }), a); back(res, c, 'butce'); });
org.post('/org/:id/gorev/:tid', (req, res) => { const c = ctx(req); q.run('UPDATE org_tasks SET status = ? WHERE id = ? AND event_id = ?', v.oneOf(req.body, 'status', 'Durum', ['todo', 'doing', 'done'] as const), intParam(req.params.tid), c.ev.id); back(res, c, 'butce'); });

/* ---------- Belgeler ---------- */
org.get('/org/:id/sertifikalar', (req, res) => {
  const c = ctx(req);
  const certs = q.all('SELECT c.*, u.name FROM certificates c JOIN users u ON u.id = c.user_id WHERE event_id = ? ORDER BY c.kind, u.name', c.ev.id);
  shell(req, res, c, 'sertifikalar', 'Sertifika ve belgeler', html`<form method="post" action="/org/${c.ev.id}/sertifika-otomatik" class="panel row gap wrap">${csrfField(req.csrf)}
      <p>Devam koşulunu (%${c.ev.attendance_threshold}) karşılayan katılımcılar, eğitmenler, jüri ve ödül alan takımlar için belgeleri oluştur. Daha önce oluşturulanlar tekrar oluşturulmaz.</p>
      <button class="btn">Belgeleri oluştur</button></form>
    <div class="table-wrap"><table><thead><tr><th>Kişi</th><th>Belge</th><th>Numara</th><th>Durum</th><th></th></tr></thead><tbody>
    ${certs.map((x) => html`<tr><td>${x.name}</td><td>${x.title}</td><td><code>${x.code}</code></td><td>${x.revoked_at ? html`<span class="chip chip-failed">İptal</span><small>${x.revoke_reason}</small>` : chip('confirmed')}</td>
      <td>${x.revoked_at ? '' : html`<a class="linkbtn" href="/sertifika/${x.code}.pdf">PDF</a><form method="post" action="/org/${c.ev.id}/sertifika/${x.id}/iptal" class="row gap">${csrfField(req.csrf)}<input name="reason" placeholder="İptal gerekçesi" aria-label="Gerekçe" required class="w-sm"><button class="linkbtn" data-confirm="Belge iptal edilsin mi? Doğrulama sayfasında geçersiz görünecek.">İptal et</button></form>`}</td></tr>`)}</tbody></table></div>
    ${certs.length ? '' : empty('Henüz belge oluşturulmadı.')}`);
});
org.post('/org/:id/sertifika-otomatik', (req, res) => { const c = ctx(req); const r = autoIssueCertificates(c.ev.id, req.user!.id, attendanceRate); back(res, c, 'sertifikalar', `${r.issued} belge oluşturuldu, devam koşulunu karşılamayan ${r.skipped} katılımcı atlandı.`); });
org.post('/org/:id/sertifika/:cid/iptal', (req, res) => {
  const c = ctx(req);
  const r = q.run(`UPDATE certificates SET revoked_at = datetime('now'), revoke_reason = ? WHERE id = ? AND event_id = ? AND revoked_at IS NULL`, v.str(req.body, 'reason', 'Gerekçe', { max: 200 }), intParam(req.params.cid), c.ev.id);
  if (!r.changes) throw notFound();
  audit(req.user!.id, 'cert.revoke', 'certificate', Number(req.params.cid));
  back(res, c, 'sertifikalar', 'Belge iptal edildi.');
});

/* ---------- E-posta gönderim durumu ---------- */
org.get('/org/:id/eposta', (req, res) => {
  const c = ctx(req);
  const rows = q.all(`SELECT * FROM email_outbox WHERE to_addr IN (SELECT email FROM applications WHERE event_id = ? UNION SELECT u.email FROM event_roles r JOIN users u ON u.id = r.user_id WHERE r.event_id = ?) ORDER BY id DESC LIMIT 100`, c.ev.id, c.ev.id);
  shell(req, res, c, 'eposta', 'E-posta gönderimleri', html`<form method="post" action="/org/${c.ev.id}/eposta/yeniden" class="row gap">${csrfField(req.csrf)}<button class="btn btn-sm">Başarısızları şimdi yeniden dene</button></form>
    <div class="table-wrap"><table><thead><tr><th>Alıcı</th><th>Konu</th><th>Durum</th><th>Deneme</th><th>Hata</th><th>Zaman</th></tr></thead><tbody>
    ${rows.map((m) => html`<tr><td>${m.to_addr}</td><td>${m.subject}</td><td>${chip(m.status)}</td><td>${m.attempts}</td><td><small>${m.last_error ?? ''}</small></td><td><small>${fmtDate(m.sent_at ?? m.created_at)}</small></td></tr>`)}</tbody></table></div>`);
});
org.post('/org/:id/eposta/yeniden', ah(async (req, res) => {
  const c = ctx(req);
  q.run(`UPDATE email_outbox SET next_attempt_at = datetime('now'), attempts = MIN(attempts, 5) WHERE status = 'failed'`);
  await processOutbox(100);
  back(res, c, 'eposta', 'Yeniden deneme tamamlandı.');
}));

/* ---------- CSV raporları ---------- */
org.get('/org/:id/rapor/:name.csv', (req, res) => {
  const c = ctx(req);
  const id = c.ev.id;
  let rows: Row[] = [];
  switch (req.params.name) {
    case 'basvurular': rows = ranking(id).map((a, i) => ({ sira: i + 1, ad: a.full_name, ogrenci_no: a.student_no, kategori: tr(a.category), fakulte: a.faculty, bolum: a.department, sinif: a.grade_year, gno: a.gpa, puan: a.total, bonus: a.bonus, onceki_ret: a.prior_rejections, durum: tr(a.status) })); break;
    case 'devam': rows = q.all(`SELECT u.id, u.name FROM event_roles r JOIN users u ON u.id = r.user_id WHERE r.event_id = ? AND r.role = 'participant'`, id).map((u) => { const a = attendanceRate(id, u.id); return { ad: u.name, devam_orani: a.rate, devamsizlik: a.absent, kosul: a.rate >= c.ev.attendance_threshold ? 'sağlıyor' : 'sağlamıyor' }; }); break;
    case 'hakedis': rows = q.all(`SELECT u.name ad, p.role rol, t.title egitim, p.minutes sure_dk, p.hourly_kurus/100.0 saatlik_tl, p.amount_kurus/100.0 tutar_tl, p.status durum, p.paid_at odeme_tarihi, p.payment_note aciklama FROM payouts p JOIN users u ON u.id = p.user_id JOIN trainings t ON t.id = p.training_id WHERE t.event_id = ?`, id); break;
    case 'sonuclar': rows = results(id).map((r) => ({ sira: r.rank, oyun: r.title, takim: r.team, puan: r.score, juri: r.reviews, halk_oyu: r.votes })); break;
    case 'butce': rows = q.all(`SELECT kind tur, category kategori, amount_kurus/100.0 tutar_tl, note FROM budget_items WHERE event_id = ? UNION ALL SELECT 'income', 'Sponsor: ' || name, cash_kurus/100.0, in_kind FROM sponsors WHERE event_id = ?`, id, id); break;
    default: throw notFound();
  }
  audit(req.user!.id, 'report.export', 'event', id, { report: req.params.name });
  res.type('text/csv; charset=utf-8').setHeader('Content-Disposition', `attachment; filename="${c.ev.slug}-${req.params.name}.csv"`);
  res.send(toCsv(rows));
});

export { certCode };
