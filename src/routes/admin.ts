import { Router } from 'express';
import { q, tx } from '../db/index.js';
import { html, raw, csrfField, field, select, fmtDate, chip, empty, tr } from '../lib/html.js';
import { page, flash, requireLogin, requireAdmin, revokeAllSessions, intParam } from '../lib/http.js';
import { v } from '../lib/validate.js';
import { badRequest, notFound } from '../lib/errors.js';
import { audit } from '../lib/security.js';

export const admin = Router();
admin.use('/yonetim', requireLogin, requireAdmin);

admin.get('/yonetim', (req, res) => {
  const s = String(req.query.ara ?? '').slice(0, 60);
  const users = q.all(`SELECT u.*, (SELECT group_concat(DISTINCT r.role) FROM event_roles r WHERE r.user_id = u.id) roles FROM users u
    WHERE u.name LIKE ? OR u.email LIKE ? ORDER BY u.id DESC LIMIT 50`, `%${s}%`, `%${s}%`);
  const events = q.all('SELECT * FROM events ORDER BY year DESC, id DESC');
  // Yıllar arası karşılaştırma
  const years = q.all(`SELECT e.year, COUNT(DISTINCT a.id) apps, SUM(a.status = 'confirmed') part, SUM(a.prior_rejections > 0) rep,
    (SELECT COUNT(*) FROM games g JOIN events e2 ON e2.id = g.event_id WHERE e2.year = e.year) games
    FROM events e LEFT JOIN applications a ON a.event_id = e.id GROUP BY e.year ORDER BY e.year`);
  const maxA = Math.max(1, ...years.map((y) => y.apps));
  const audits = q.all('SELECT a.*, u.name FROM audit_log a LEFT JOIN users u ON u.id = a.user_id ORDER BY a.id DESC LIMIT 25');
  page(req, res, 'Yönetim', html`<h1>Sistem yönetimi</h1>
    <div class="cols"><section class="panel"><h2>Etkinlikler</h2>
      <ul class="log">${events.map((e) => html`<li>${chip(e.status)} <a href="/org/${e.id}"><b>${e.name}</b></a> <small>${e.year}</small></li>`)}</ul>
      <form method="post" action="/yonetim/etkinlik" class="stack">${csrfField(req.csrf)}<h3>Yeni etkinlik</h3><div class="grid2">
        ${field('Ad', 'name', { required: true, attrs: 'maxlength="120"' })}${field('Yıl', 'year', { type: 'number', required: true, value: new Date().getFullYear() + 1 })}
        ${field('Kısa ad (URL)', 'slug', { required: true, attrs: 'pattern="[a-z0-9-]{3,40}"', hint: 'ör. jam-2027' })}
        ${select('Önceki ayarlardan kopyala', 'copy_from', events.map((e) => [e.id, `${e.name} (${e.year})`]), '', false)}</div>
        <button class="btn btn-sm">Taslak olarak oluştur</button></form></section>
    <section class="panel"><h2>Yıllara göre</h2><ul class="bars">${years.map((y) => html`<li><span>${y.year}</span><i style="--w:${(y.apps / maxA) * 100}%"></i><b>${y.apps}</b><small>${y.part ?? 0} katılımcı, ${y.rep ?? 0} tekrar, ${y.games} oyun</small></li>`)}</ul></section></div>
    <section class="panel"><h2>Kullanıcılar</h2><form class="filters" method="get"><input name="ara" value="${s}" placeholder="Ad veya e-posta" aria-label="Kullanıcı ara"><button class="btn btn-sm">Ara</button></form>
      <div class="table-wrap"><table><thead><tr><th>Ad</th><th>E-posta</th><th>Roller</th><th>Durum</th><th></th></tr></thead><tbody>
      ${users.map((u) => html`<tr><td>${u.name}${u.is_admin ? html` <span class="chip chip-published">Yönetici</span>` : ''}</td><td>${u.email}</td><td><small>${(u.roles ?? '').split(',').filter(Boolean).map(tr).join(', ')}</small></td>
        <td>${u.is_active ? chip('confirmed') : html`<span class="chip chip-failed">Pasif</span>`}</td>
        <td>${u.id !== req.user!.id ? html`<form method="post" action="/yonetim/kullanici/${u.id}/durum">${csrfField(req.csrf)}<button class="linkbtn" data-confirm="${u.is_active ? 'Hesap pasifleştirilsin ve tüm oturumları kapatılsın mı?' : 'Hesap yeniden etkinleştirilsin mi?'}">${u.is_active ? 'Pasifleştir' : 'Etkinleştir'}</button></form>` : ''}</td></tr>`)}</tbody></table></div></section>
    <section class="panel"><h2>Fakülte ve bölümler</h2><form method="post" action="/yonetim/bolum" class="inline-form">${csrfField(req.csrf)}
      ${field('Fakülte / yüksekokul', 'faculty', { required: true, attrs: 'list="facs" maxlength="120"' })}<datalist id="facs">${q.all('SELECT name FROM faculties').map((f) => html`<option>${f.name}</option>`)}</datalist>
      ${field('Bölüm', 'department', { required: true, attrs: 'maxlength="120"' })}<button class="btn btn-sm">Ekle</button></form></section>
    <section class="panel"><h2>Denetim kaydı</h2>${audits.length ? html`<ul class="log">${audits.map((a) => html`<li><small>${fmtDate(a.created_at)}</small> <b>${a.name ?? 'sistem'}</b> ${a.action} <small>${a.entity}#${a.entity_id ?? ''}</small></li>`)}</ul>` : empty('Kayıt yok.')}</section>`);
});

admin.post('/yonetim/etkinlik', (req, res) => {
  const name = v.str(req.body, 'name', 'Ad', { max: 120 }), year = v.int(req.body, 'year', 'Yıl', 2000, 2100);
  const slug = v.str(req.body, 'slug', 'Kısa ad', { pattern: /^[a-z0-9-]{3,40}$/, msg: 'Kısa ad 3–40 küçük harf, rakam veya tire olmalı.' });
  const from = Number(req.body.copy_from) || null;
  const id = tx(() => {
    if (q.get('SELECT 1 FROM events WHERE slug = ?', slug)) throw badRequest('Bu kısa ad kullanımda.');
    const src = from ? q.get('SELECT * FROM events WHERE id = ?', from) : null;
    // Kopyalama yalnızca AYARLARI alır; kişiler, başvurular, tarihler ve gizli tema kopyalanmaz.
    const copyCols = ['description', 'location', 'contact', 'rules', 'confirm_hours', 'quota_programmer', 'quota_designer', 'team_count', 'team_programmers', 'team_designers', 'attendance_threshold', 'priority_years', 'priority_bonus', 'prior_reject_bonus', 'creative_config', 'optional_fields'];
    const eid = src
      ? q.run(`INSERT INTO events(slug, name, year, copied_from, ${copyCols.join(',')}) VALUES (?,?,?,?,${copyCols.map(() => '?').join(',')})`, slug, name, year, from, ...copyCols.map((c) => src[c])).id
      : q.run('INSERT INTO events(slug, name, year) VALUES (?,?,?)', slug, name, year).id;
    const th = src ? q.get('SELECT * FROM event_themes WHERE id = ?', src.current_theme_id) : null;
    const tid = q.run('INSERT INTO event_themes(event_id, version, primary_color, accent_color, bg_color, font, layout, pattern, tagline) VALUES (?,1,?,?,?,?,?,?,?)', eid,
      th?.primary_color ?? '#6c3cf0', th?.accent_color ?? '#ffc21a', th?.bg_color ?? '#eef2f7', th?.font ?? 'Bricolage Grotesque', th?.layout ?? 'map', th?.pattern ?? 'dots', '').id;
    q.run('UPDATE events SET current_theme_id = ? WHERE id = ?', tid, eid);
    if (src) for (const c of q.all('SELECT scope, name, weight, max_score FROM criteria WHERE event_id = ?', from)) q.run('INSERT INTO criteria(event_id, scope, name, weight, max_score) VALUES (?,?,?,?,?)', eid, c.scope, c.name, c.weight, c.max_score);
    q.run(`INSERT INTO event_roles(user_id, event_id, role) VALUES (?,?,'organizer')`, req.user!.id, eid);
    audit(req.user!.id, 'event.create', 'event', eid, { copiedFrom: from });
    return eid;
  });
  flash(res, 'ok', 'Etkinlik taslak olarak oluşturuldu.');
  res.redirect(`/org/${id}/ayarlar`);
});

admin.post('/yonetim/kullanici/:id/durum', (req, res) => {
  const id = intParam(req.params.id);
  if (id === req.user!.id) throw badRequest('Kendi hesabınızı pasifleştiremezsiniz.');
  const u = q.get('SELECT is_active FROM users WHERE id = ?', id);
  if (!u) throw notFound();
  q.run('UPDATE users SET is_active = ? WHERE id = ?', u.is_active ? 0 : 1, id);
  if (u.is_active) revokeAllSessions(id);
  audit(req.user!.id, u.is_active ? 'user.deactivate' : 'user.activate', 'user', id);
  flash(res, 'ok', 'Kullanıcı durumu güncellendi.');
  res.redirect('/yonetim');
});

admin.post('/yonetim/bolum', (req, res) => {
  const fac = v.str(req.body, 'faculty', 'Fakülte', { max: 120 }), dep = v.str(req.body, 'department', 'Bölüm', { max: 120 });
  tx(() => {
    q.run('INSERT OR IGNORE INTO faculties(name) VALUES (?)', fac);
    const f = q.get('SELECT id FROM faculties WHERE name = ?', fac)!;
    q.run('INSERT OR IGNORE INTO departments(faculty_id, name) VALUES (?,?)', f.id, dep);
  });
  flash(res, 'ok', 'Bölüm eklendi.');
  res.redirect('/yonetim');
});

export { raw };
