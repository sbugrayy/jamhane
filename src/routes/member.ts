import { Router } from 'express';
import PDFDocument from 'pdfkit';
import QRCode from 'qrcode';
import { existsSync } from 'node:fs';
import { q, tx, type Row } from '../db/index.js';
import { html, raw, csrfField, field, select, fmtDate, para, safeUrl, empty, chip, meter, money, countdown, levelMap, tr, type Theme } from '../lib/html.js';
import { ah, page, flash, verifyCsrf, requireLogin, eventRoles, assertEventRole, intParam } from '../lib/http.js';
import { memUpload, storeFile, readStored, extractGameZip } from '../lib/files.js';
import { v, nowIso } from '../lib/validate.js';
import { config } from '../config.js';
import { gamePlayer } from '../lib/player.js';
import { badRequest, forbidden, notFound } from '../lib/errors.js';
import { audit } from '../lib/security.js';
import { respond } from '../services/selection.js';
import { attendanceRate, checkIn, creativeSlots, visibleCreativeInputs } from '../services/camp.js';
import { addVersion, assertSubmissionOpen, finalizeVersion, revealedTheme, saveReview, isAfterDeadline } from '../services/jam.js';
import { membership } from '../services/teams.js';
import { notify } from '../lib/mail.js';

export const member = Router();
member.use(requireLogin);

const themeOf = (eventId: number) => q.get<Theme>('SELECT t.* FROM events e JOIN event_themes t ON t.id = e.current_theme_id WHERE e.id = ?', eventId);

/* ---------- Rol bazlı panel ---------- */
member.get('/panel', (req, res) => {
  const uid = req.user!.id;
  const apps = q.all(`SELECT a.*, e.name ev, e.slug, e.app_close, e.phase FROM applications a JOIN events e ON e.id = a.event_id WHERE a.user_id = ? ORDER BY a.id DESC`, uid);
  const roles = q.all(`SELECT r.event_id, r.role, e.name, e.slug, e.phase, e.status FROM event_roles r JOIN events e ON e.id = r.event_id WHERE r.user_id = ? ORDER BY e.year DESC`, uid);
  const evIds = [...new Set(roles.map((r) => r.event_id))];
  const anns = evIds.length ? q.all(`SELECT a.*, e.name ev FROM announcements a JOIN events e ON e.id = a.event_id
    WHERE a.event_id IN (${evIds.map(() => '?').join(',')}) AND a.publish_at <= ? ORDER BY a.publish_at DESC LIMIT 5`, ...evIds, nowIso())
    .filter((a) => a.audience === 'all' || roles.some((r) => r.event_id === a.event_id && r.role === a.audience)) : [];
  const certs = q.all(`SELECT c.*, e.name ev FROM certificates c JOIN events e ON e.id = c.event_id WHERE c.user_id = ? ORDER BY c.id DESC`, uid);

  const blocks = evIds.map((eid) => {
    const rs = roles.filter((r) => r.event_id === eid);
    const e = rs[0];
    const has = (r: string) => rs.some((x) => x.role === r);
    const out: unknown[] = [];
    if (has('organizer')) out.push(html`<a class="tile tile-org" href="/org/${eid}"><b>Organizasyon paneli</b><span>Başvurular, seçim, program, takımlar, jüri, bütçe</span></a>`);
    if (has('participant')) {
      const att = attendanceRate(eid, uid);
      const ev = q.get('SELECT attendance_threshold FROM events WHERE id = ?', eid)!;
      const team = q.get('SELECT t.id, t.name, t.color FROM team_members tm JOIN teams t ON t.id = tm.team_id WHERE tm.event_id = ? AND tm.user_id = ?', eid, uid);
      out.push(html`<div class="tile"><b>Devam durumun</b>${meter(att.rate, 100, 'Devam oranı', ev.attendance_threshold)}
        <small>${att.absent} devamsızlık. Sertifika için en az %${ev.attendance_threshold} gerekiyor.</small>
        ${att.rate < ev.attendance_threshold ? html`<small class="warn-text">Devam koşulunun altındasın.</small>` : ''}</div>`);
      out.push(html`<a class="tile" href="/egitimler/${eid}"><b>Eğitimler ve materyaller</b><span>Program, sunumlar, soru-cevap</span></a>`);
      out.push(html`<a class="tile" href="/yaratici/${eid}"><b>Yaratıcı girdilerin</b><span>Kavram, renk ve cümlen</span></a>`);
      out.push(team ? html`<a class="tile" href="/takim/${team.id}" style="--team:${team.color}"><b>Takımın: ${team.name}</b><span>Görevler, devlog, oyun teslimi</span></a>` : html`<div class="tile muted"><b>Takım</b><span>Takımlar henüz oluşturulmadı.</span></div>`);
    }
    if (has('trainer') || has('assistant')) out.push(html`<a class="tile" href="/egitimler/${eid}"><b>Eğitimlerin</b><span>Materyal paylaş, soruları yanıtla</span></a>`, html`<a class="tile" href="/hakedis"><b>Hakedişlerin</b><span>Süreler ve ödemeler</span></a>`);
    if (has('jury')) out.push(html`<a class="tile" href="/juri/${eid}"><b>Jüri değerlendirmesi</b><span>Teslim edilen oyunları puanla</span></a>`);
    return html`<section class="ev-block"><header><h2>${e.name}</h2><div class="row gap">${rs.map((r) => chip(r.role))}</div></header>
      <div class="tiles">${out}</div></section>`;
  });

  page(req, res, 'Panelim', html`<h1>Merhaba, ${req.user!.name.split(' ')[0]}</h1>
    ${apps.length ? html`<section class="ev-block"><header><h2>Başvuruların</h2></header><div class="stack">
      ${apps.map((a) => html`<article class="app-row">
        <div><b>${a.ev}</b><small>${a.category === 'programmer' ? 'Programcı' : 'Tasarımcı'} başvurusu, ${fmtDate(a.created_at, false)}</small></div>
        ${chip(a.status)}
        ${!a.email_verified ? html`<span class="chip chip-failed">E-posta doğrulanmadı</span>` : ''}
        ${a.status === 'accepted' ? html`<div class="invite">${countdown(a.confirm_deadline, 'Onay için kalan')}
          <form method="post" action="/basvuru/${a.id}/yanit" class="row gap">${csrfField(req.csrf)}
            <button class="btn" name="karar" value="evet">Katılımımı onayla</button>
            <button class="btn btn-ghost" name="karar" value="hayir" data-confirm="Katılmayacağını onaylıyor musun? Yerin yedek adaya verilecek.">Katılmayacağım</button></form></div>` : ''}
        ${a.status === 'submitted' && new Date(a.app_close) > new Date() ? html`<a class="btn btn-sm btn-ghost" href="/basvuru/${a.id}/duzenle">Güncelle</a>` : ''}
      </article>`)}</div></section>` : ''}
    ${anns.length ? html`<section class="ev-block"><header><h2>Duyurular</h2></header><ul class="anns">${anns.map((a) => html`<li><b>${a.title}</b><small>${a.ev}, ${fmtDate(a.publish_at)}</small>${para(a.body)}</li>`)}</ul></section>` : ''}
    ${blocks}
    ${certs.length ? html`<section class="ev-block"><header><h2>Belgelerin</h2></header><ul class="certs">${certs.map((c) => html`<li class="${c.revoked_at ? 'revoked' : ''}"><b>${c.title}</b><code>${c.code}</code>
      ${c.revoked_at ? html`<span class="chip chip-failed">İptal edildi</span>` : html`<a class="btn btn-sm" href="/sertifika/${c.code}.pdf">PDF indir</a>`}</li>`)}</ul></section>` : ''}
    ${!apps.length && !evIds.length ? empty('Henüz bir etkinliğe kaydın yok. Açık etkinliklere ana sayfadan başvurabilirsin.') : ''}
    <p><a href="/profil">Profilini düzenle</a> · <a href="/sifre-degistir">Parola değiştir</a></p>`);
});

member.post('/basvuru/:id/yanit', (req, res) => {
  respond(intParam(req.params.id), req.user!.id, req.body.karar === 'evet');
  flash(res, 'ok', req.body.karar === 'evet' ? 'Katılımın onaylandı. Kampta görüşmek üzere!' : 'Yanıtın kaydedildi.');
  res.redirect('/panel');
});

member.get('/profil', (req, res) => {
  const u = q.get('SELECT name, bio FROM users WHERE id = ?', req.user!.id)!;
  page(req, res, 'Profil', html`<section class="narrow panel"><h1>Profil</h1><form method="post" class="stack">${csrfField(req.csrf)}
    ${field('Ad soyad', 'name', { required: true, value: u.name, attrs: 'maxlength="120"' })}
    ${field('Hakkımda', 'bio', { textarea: true, value: u.bio, attrs: 'maxlength="600"' })}<button class="btn">Profili kaydet</button></form></section>`);
});
member.post('/profil', (req, res) => {
  q.run('UPDATE users SET name = ?, bio = ? WHERE id = ?', v.str(req.body, 'name', 'Ad', { min: 3, max: 120 }), v.opt(req.body, 'bio', 'Hakkımda', 600), req.user!.id);
  flash(res, 'ok', 'Profil kaydedildi.');
  res.redirect('/profil');
});

/* Başvuru güncelleme (yalnızca sahibi, yalnızca süre içinde, yalnızca değerlendirme başlamadan) */
member.get('/basvuru/:id/duzenle', (req, res) => {
  const a = q.get('SELECT a.*, e.app_close, e.slug, e.name ev FROM applications a JOIN events e ON e.id = a.event_id WHERE a.id = ? AND a.user_id = ?', intParam(req.params.id), req.user!.id);
  if (!a) throw notFound();
  if (a.status !== 'submitted' || new Date(a.app_close) < new Date()) throw forbidden('Bu başvuru artık güncellenemez.');
  page(req, res, 'Başvuruyu güncelle', html`<section class="narrow panel"><h1>${a.ev} başvurusu</h1>
    <form method="post" class="stack">${csrfField(req.csrf)}
      ${field('Telefon', 'phone', { required: true, value: a.phone, attrs: 'pattern="(\\+90|0)?5\\d{9}"' })}
      ${field('GitHub', 'github', { type: 'url', value: a.github })}${field('Portfolyo', 'portfolio', { type: 'url', value: a.portfolio })}
      ${field('Deneyim', 'experience', { textarea: true, value: a.experience })}${field('Araçlar', 'tools', { value: a.tools })}
      ${field('Motivasyon', 'motivation', { textarea: true, value: a.motivation })}
      <p class="muted small">Kimlik, öğrenim ve kategori bilgilerini değiştirmek için organizatörle iletişime geç.</p>
      <button class="btn">Değişiklikleri kaydet</button></form></section>`);
});
member.post('/basvuru/:id/duzenle', (req, res) => {
  const id = intParam(req.params.id);
  const a = q.get('SELECT a.status, e.app_close FROM applications a JOIN events e ON e.id = a.event_id WHERE a.id = ? AND a.user_id = ?', id, req.user!.id);
  if (!a) throw notFound();
  if (a.status !== 'submitted' || new Date(a.app_close) < new Date()) throw forbidden('Bu başvuru artık güncellenemez.');
  q.run(`UPDATE applications SET phone=?, github=?, portfolio=?, experience=?, tools=?, motivation=?, updated_at=datetime('now') WHERE id=?`,
    v.str(req.body, 'phone', 'Telefon', { pattern: /^(\+90|0)?5\d{9}$/ }), v.url(req.body, 'github', 'GitHub'), v.url(req.body, 'portfolio', 'Portfolyo'),
    v.opt(req.body, 'experience', 'Deneyim'), v.opt(req.body, 'tools', 'Araçlar', 300), v.opt(req.body, 'motivation', 'Motivasyon'), id);
  flash(res, 'ok', 'Başvurun güncellendi.');
  res.redirect('/panel');
});

/* Transkript: yalnızca sahibi veya o etkinliğin organizatörü (IDOR koruması) */
member.get('/dosya/transkript/:appId', (req, res) => {
  const a = q.get('SELECT id, event_id, user_id, transcript_file FROM applications WHERE id = ?', intParam(req.params.appId));
  if (!a) throw notFound();
  if (a.user_id !== req.user!.id) assertEventRole(req, a.event_id, 'organizer');
  audit(req.user!.id, 'transcript.view', 'application', a.id, undefined, req.ip);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', 'inline; filename="transkript.pdf"');
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
  res.send(readStored('private', a.transcript_file));
});

/* ---------- Bildirimler ---------- */
member.get('/bildirimler', (req, res) => {
  const rows = q.all('SELECT * FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 50', req.user!.id);
  page(req, res, 'Bildirimler', html`<section class="narrow"><div class="row between"><h1>Bildirimler</h1>
    <form method="post" action="/bildirimler/okundu">${csrfField(req.csrf)}<button class="btn btn-sm btn-ghost">Tümünü okundu yap</button></form></div>
    ${rows.length ? html`<ul class="notifs">${rows.map((n) => html`<li class="${n.read_at ? '' : 'unread'}"><b>${n.title}</b><span>${n.body}</span><small>${fmtDate(n.created_at)}</small>${n.link?.startsWith('/') ? html`<a href="${n.link}">Aç</a>` : ''}</li>`)}</ul>` : empty('Yeni bildirimin yok.')}</section>`);
});
member.post('/bildirimler/okundu', (req, res) => {
  q.run(`UPDATE notifications SET read_at = datetime('now') WHERE user_id = ? AND read_at IS NULL`, req.user!.id);
  res.redirect('/bildirimler');
});

/* ---------- QR yoklama (mobil) ---------- */
member.get('/yoklama', (req, res) => {
  const t = String(req.query.t ?? '');
  page(req, res, 'Yoklama', html`<section class="narrow center-card panel"><h1>Yoklamaya katıl</h1>
    <p class="muted">Eğitim ekranındaki QR kodu telefonunla okuttuysan aşağıdaki düğmeye bas.</p>
    <form method="post" action="/yoklama" class="stack">${csrfField(req.csrf)}<input type="hidden" name="t" value="${t}">
    <button class="btn btn-lg" ${t ? '' : raw('disabled')}>Buradayım</button></form></section>`);
});
member.post('/yoklama', (req, res) => {
  const r = checkIn(String(req.body.t ?? ''), req.user!.id);
  flash(res, 'ok', `${r.training}: yoklaman alındı (${tr(r.status)}).`);
  res.redirect('/panel');
});

/* ---------- Eğitimler: materyal, soru, değerlendirme ---------- */
member.get('/egitimler/:eventId', (req, res) => {
  const eid = intParam(req.params.eventId);
  const roles = assertEventRole(req, eid, 'participant', 'trainer', 'assistant', 'organizer');
  const ev = q.get('SELECT * FROM events WHERE id = ?', eid)!;
  const trs = q.all(`SELECT t.*, (SELECT group_concat(u.name, ', ') FROM training_staff s JOIN users u ON u.id = s.user_id WHERE s.training_id = t.id) staff,
    (SELECT 1 FROM training_staff s WHERE s.training_id = t.id AND s.user_id = ?) mine FROM trainings t WHERE t.event_id = ? ORDER BY starts_at`, req.user!.id, eid);
  const myAtt = new Map(q.all('SELECT training_id, status FROM attendance WHERE user_id = ?', req.user!.id).map((a) => [a.training_id, a.status]));
  page(req, res, 'Eğitimler', html`<a class="back" href="/panel">Panelim</a><h1>${ev.name}: kamp programı</h1>
    <div class="calendar">${trs.map((t) => {
      const mats = q.all('SELECT * FROM materials WHERE training_id = ? ORDER BY id', t.id);
      const qs = q.all('SELECT qq.*, u.name FROM questions qq JOIN users u ON u.id = qq.user_id WHERE training_id = ? ORDER BY id', t.id);
      const canTeach = t.mine || roles.has('organizer');
      return html`<article class="session panel" id="t${t.id}">
        <header><time>${fmtDate(t.starts_at)}</time><h2>${t.title}</h2><p>${t.location}, ${t.planned_minutes} dk, ${t.staff ?? 'eğitmen atanmadı'}</p>
          ${roles.has('participant') ? (myAtt.has(t.id) ? chip(myAtt.get(t.id)) : '') : ''}</header>
        ${para(t.description)}
        <h3>Materyaller</h3>${mats.length ? html`<ul class="mats">${mats.map((m) => html`<li><span class="mat-kind">${m.kind}</span>${m.file ? html`<a href="/materyal/${m.id}">${m.title}</a>` : html`<a href="${safeUrl(m.url)}" target="_blank" rel="noopener nofollow">${m.title}</a>`}</li>`)}</ul>` : html`<p class="muted">Henüz materyal yok.</p>`}
        ${canTeach ? html`<form method="post" action="/egitim/${t.id}/materyal" enctype="multipart/form-data" class="inline-form">${csrfField(req.csrf)}
          ${select('Tür', 'kind', [['slides', 'Sunum'], ['pdf', 'PDF'], ['code', 'Kaynak kod'], ['video', 'Video'], ['link', 'Bağlantı'], ['note', 'Not']])}
          ${field('Başlık', 'title', { required: true })}${field('Bağlantı', 'url', { type: 'url' })}${field('veya PDF', 'file', { type: 'file', attrs: 'accept="application/pdf"' })}
          <button class="btn btn-sm">Paylaş</button></form>` : ''}
        <h3>Sorular</h3>${qs.length ? html`<ul class="qa">${qs.map((x) => html`<li><p><b>${x.name}:</b> ${x.body}</p>${x.answer ? html`<p class="answer">${x.answer}</p>` : canTeach ? html`<form method="post" action="/soru/${x.id}/yanit" class="row gap">${csrfField(req.csrf)}<input name="answer" aria-label="Yanıt" required maxlength="2000"><button class="btn btn-sm">Yanıtla</button></form>` : html`<small class="muted">Yanıt bekleniyor</small>`}</li>`)}</ul>` : ''}
        ${roles.has('participant') ? html`<form method="post" action="/egitim/${t.id}/soru" class="row gap">${csrfField(req.csrf)}<input name="body" aria-label="Sorun" placeholder="Bu eğitimle ilgili bir soru sor" required maxlength="1000"><button class="btn btn-sm btn-ghost">Sor</button></form>
          ${new Date(t.starts_at) < new Date() ? html`<form method="post" action="/egitim/${t.id}/degerlendir" class="row gap rate">${csrfField(req.csrf)}<label for="r${t.id}">Eğitimi puanla</label>
            <select id="r${t.id}" name="rating">${[5, 4, 3, 2, 1].map((n) => html`<option>${n}</option>`)}</select><input name="comment" aria-label="Yorum" placeholder="Kısa yorum (isteğe bağlı)" maxlength="500"><button class="btn btn-sm btn-ghost">Gönder</button></form>` : ''}` : ''}
      </article>`;
    })}</div>${trs.length ? '' : empty('Program henüz yayınlanmadı.')}`, { theme: themeOf(eid) });
});

const trainingCtx = (req: any, id: number) => {
  const t = q.get('SELECT * FROM trainings WHERE id = ?', id);
  if (!t) throw notFound();
  return t;
};
const assertTeaches = (req: any, t: Row) => {
  const mine = q.get('SELECT 1 FROM training_staff WHERE training_id = ? AND user_id = ?', t.id, req.user.id);
  if (!mine) assertEventRole(req, t.event_id, 'organizer');
};
member.post('/egitim/:id/materyal', memUpload(25 * 1024 * 1024).single('file'), verifyCsrf, (req, res) => {
  const t = trainingCtx(req, intParam(req.params.id));
  assertTeaches(req, t);
  const kind = v.oneOf(req.body, 'kind', 'Tür', ['note', 'slides', 'pdf', 'code', 'video', 'link'] as const);
  const url = v.url(req.body, 'url', 'Bağlantı');
  const file = req.file ? storeFile(req.file.buffer, 'pdf', 'private') : null;
  if (!url && !file) throw badRequest('Bağlantı veya PDF dosyası ekleyin.');
  q.run('INSERT INTO materials(training_id, user_id, kind, title, url, file) VALUES (?,?,?,?,?,?)', t.id, req.user!.id, kind, v.str(req.body, 'title', 'Başlık', { max: 150 }), url, file);
  for (const p of q.all(`SELECT user_id FROM event_roles WHERE event_id = ? AND role = 'participant'`, t.event_id)) notify(p.user_id, `Yeni materyal: ${t.title}`, '', `/egitimler/${t.event_id}#t${t.id}`);
  flash(res, 'ok', 'Materyal paylaşıldı.');
  res.redirect(`/egitimler/${t.event_id}#t${t.id}`);
});
member.get('/materyal/:id', (req, res) => {
  const m = q.get('SELECT m.*, t.event_id FROM materials m JOIN trainings t ON t.id = m.training_id WHERE m.id = ?', intParam(req.params.id));
  if (!m?.file) throw notFound();
  assertEventRole(req, m.event_id, 'participant', 'trainer', 'assistant', 'organizer');
  res.type('application/pdf').setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
  res.send(readStored('private', m.file));
});
member.post('/egitim/:id/soru', (req, res) => {
  const t = trainingCtx(req, intParam(req.params.id));
  assertEventRole(req, t.event_id, 'participant');
  q.run('INSERT INTO questions(training_id, user_id, body) VALUES (?,?,?)', t.id, req.user!.id, v.str(req.body, 'body', 'Soru', { max: 1000 }));
  for (const s of q.all('SELECT user_id FROM training_staff WHERE training_id = ?', t.id)) notify(s.user_id, `Yeni soru: ${t.title}`, '', `/egitimler/${t.event_id}#t${t.id}`);
  res.redirect(`/egitimler/${t.event_id}#t${t.id}`);
});
member.post('/soru/:id/yanit', (req, res) => {
  const x = q.get('SELECT qq.*, t.event_id, t.id tid FROM questions qq JOIN trainings t ON t.id = qq.training_id WHERE qq.id = ?', intParam(req.params.id));
  if (!x) throw notFound();
  assertTeaches(req, { id: x.tid, event_id: x.event_id });
  q.run('UPDATE questions SET answer = ?, answered_by = ? WHERE id = ?', v.str(req.body, 'answer', 'Yanıt', { max: 2000 }), req.user!.id, x.id);
  notify(x.user_id, 'Sorun yanıtlandı', '', `/egitimler/${x.event_id}#t${x.tid}`);
  res.redirect(`/egitimler/${x.event_id}#t${x.tid}`);
});
member.post('/egitim/:id/degerlendir', (req, res) => {
  const t = trainingCtx(req, intParam(req.params.id));
  assertEventRole(req, t.event_id, 'participant');
  q.run(`INSERT INTO training_feedback(training_id, user_id, rating, comment) VALUES (?,?,?,?) ON CONFLICT(training_id, user_id) DO UPDATE SET rating = excluded.rating, comment = excluded.comment`,
    t.id, req.user!.id, v.int(req.body, 'rating', 'Puan', 1, 5), v.opt(req.body, 'comment', 'Yorum', 500));
  flash(res, 'ok', 'Değerlendirmen kaydedildi.');
  res.redirect(`/egitimler/${t.event_id}#t${t.id}`);
});

/* ---------- Hakediş (eğitmen yalnızca kendi kayıtlarını görür) ---------- */
member.get('/hakedis', (req, res) => {
  const rows = q.all(`SELECT p.*, t.title, t.starts_at, e.name ev FROM payouts p JOIN trainings t ON t.id = p.training_id JOIN events e ON e.id = t.event_id WHERE p.user_id = ? ORDER BY t.starts_at DESC`, req.user!.id);
  const pending = q.all(`SELECT t.title, t.starts_at, s.role FROM training_staff s JOIN trainings t ON t.id = s.training_id WHERE s.user_id = ? AND t.approved_at IS NULL ORDER BY t.starts_at`, req.user!.id);
  const total = rows.reduce((a, r) => a + r.amount_kurus, 0), mins = rows.reduce((a, r) => a + r.minutes, 0);
  page(req, res, 'Hakedişlerim', html`<h1>Hakedişlerim</h1>
    <div class="hud-row"><div><b>${(mins / 60).toFixed(1)}</b><span>onaylı saat</span></div><div><b>${money(total)}</b><span>toplam hakediş</span></div>
      <div><b>${money(rows.filter((r) => r.status === 'paid').reduce((a, r) => a + r.amount_kurus, 0))}</b><span>ödenen</span></div></div>
    ${rows.length ? html`<div class="table-wrap"><table><caption class="sr">Hakediş listesi</caption><thead><tr><th>Etkinlik</th><th>Eğitim</th><th>Rol</th><th>Süre</th><th>Saatlik</th><th>Tutar</th><th>Durum</th><th>Ödeme</th></tr></thead>
      <tbody>${rows.map((r) => html`<tr><td>${r.ev}</td><td>${r.title}</td><td>${tr(r.role)}</td><td>${r.minutes} dk</td><td>${money(r.hourly_kurus)}</td><td><b>${money(r.amount_kurus)}</b></td><td>${chip(r.status)}</td><td>${r.paid_at ? html`${fmtDate(r.paid_at, false)}<br><small>${r.payment_note}</small>` : '—'}</td></tr>`)}</tbody></table></div>` : empty('Henüz onaylanmış eğitim süren yok.')}
    ${pending.length ? html`<h2>Onay bekleyen eğitimler</h2><ul class="schedule">${pending.map((p) => html`<li><time>${fmtDate(p.starts_at)}</time><b>${p.title}</b><span>${tr(p.role)}</span></li>`)}</ul>` : ''}`);
});

/* ---------- Yaratıcı girdiler ---------- */
member.get('/yaratici/:eventId', (req, res) => {
  const eid = intParam(req.params.eventId);
  assertEventRole(req, eid, 'participant');
  const ev = q.get('SELECT * FROM events WHERE id = ?', eid)!;
  const slots = creativeSlots(ev);
  const mine = new Map(q.all('SELECT kind, idx, value FROM creative_inputs WHERE event_id = ? AND user_id = ?', eid, req.user!.id).map((r) => [`${r.kind}:${r.idx}`, r.value]));
  const open = !ev.creative_deadline || new Date(ev.creative_deadline) > new Date();
  const visible = visibleCreativeInputs(eid, req.user!.id).filter((r) => r.user_id !== req.user!.id);
  page(req, res, 'Yaratıcı girdiler', html`<a class="back" href="/panel">Panelim</a><h1>Yaratıcı girdilerin</h1>
    <p class="lede">Takımın oyununun tohumları. Girdilerin takımlar kurulana kadar kimseye gösterilmez, sonra yalnızca takım arkadaşların görür.</p>
    ${ev.creative_deadline ? countdown(ev.creative_deadline, 'Düzenleme için kalan') : ''}
    <form method="post" class="creative panel">${csrfField(req.csrf)}
      ${slots.map((s) => Array.from({ length: s.count }, (_, i) => {
        const val = mine.get(`${s.kind}:${i}`) ?? '';
        const name = `${s.kind}__${i}`;
        return s.kind === 'color'
          ? html`<div class="field swatch"><label for="f_${name}">${s.label} ${i + 1}</label><input type="color" id="f_${name}" name="${name}" value="${val || '#6c3cf0'}" ${open ? '' : raw('disabled')}></div>`
          : html`<div class="field"><label for="f_${name}">${s.label} ${s.count > 1 ? i + 1 : ''}</label><input id="f_${name}" name="${name}" value="${val}" maxlength="${s.kind === 'sentence' ? 200 : 40}" ${open ? '' : raw('disabled')} required></div>`;
      }))}
      ${open ? html`<button class="btn">Girdilerimi kaydet</button>` : html`<p class="muted">Düzenleme süresi doldu.</p>`}</form>
    ${visible.length ? html`<h2>Takım arkadaşlarının girdileri</h2><div class="seeds">${visible.map((r) => r.kind === 'color' ? html`<span class="seed" style="--c:${/^#[0-9a-f]{6}$/i.test(r.value) ? r.value : '#888888'}"><i></i>${r.name}</span>` : html`<span class="seed"><b>${r.value}</b><small>${r.name}</small></span>`)}</div>` : ''}`, { theme: themeOf(eid) });
});
member.post('/yaratici/:eventId', (req, res) => {
  const eid = intParam(req.params.eventId);
  assertEventRole(req, eid, 'participant');
  const ev = q.get('SELECT * FROM events WHERE id = ?', eid)!;
  if (ev.creative_deadline && new Date(ev.creative_deadline) < new Date()) throw forbidden('Düzenleme süresi doldu.');
  tx(() => {
    for (const s of creativeSlots(ev)) for (let i = 0; i < s.count; i++) {
      const val = s.kind === 'color' ? v.color(req.body, `${s.kind}__${i}`, s.label) : v.str(req.body, `${s.kind}__${i}`, s.label, { max: s.kind === 'sentence' ? 200 : 40 });
      q.run(`INSERT INTO creative_inputs(event_id, user_id, kind, idx, value) VALUES (?,?,?,?,?) ON CONFLICT(event_id, user_id, kind, idx) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`, eid, req.user!.id, s.kind, i, val);
    }
  });
  flash(res, 'ok', 'Girdilerin kaydedildi.');
  res.redirect('/yaratici/' + eid);
});

/* ---------- Takım çalışma alanı + oyun teslimi ---------- */
const KOLON = ['todo', 'doing', 'done'] as const;
function teamCtx(req: any, teamId: number) {
  const t = q.get('SELECT t.*, e.name ev, e.slug, e.jam_start, e.jam_end, e.theme_reveal_at, e.jam_theme, e.id eid, e.phase FROM teams t JOIN events e ON e.id = t.event_id WHERE t.id = ?', teamId);
  if (!t) throw notFound();
  const me = membership(teamId, req.user.id);
  const roles = eventRoles(req.user.id, t.event_id);
  const staff = roles.has('organizer') || roles.has('trainer') || roles.has('assistant') || req.user.is_admin;
  // Ayrılan üye takım alanına erişemez; personel salt-okunur izler.
  if (!me && !staff) throw forbidden('Bu takımın çalışma alanına erişimin yok.');
  return { t, me, staff };
}
member.get('/takim/:id', (req, res) => {
  const { t, me, staff } = teamCtx(req, intParam(req.params.id));
  const members = q.all('SELECT u.id, u.name, tm.category, tm.task FROM team_members tm JOIN users u ON u.id = tm.user_id WHERE tm.team_id = ?', t.id);
  const tasks = q.all('SELECT tt.*, u.name who FROM team_tasks tt LEFT JOIN users u ON u.id = tt.assignee WHERE team_id = ? ORDER BY status, id', t.id);
  const logs = q.all('SELECT d.*, u.name FROM devlogs d JOIN users u ON u.id = d.user_id WHERE team_id = ? ORDER BY id DESC LIMIT 20', t.id);
  const tickets = q.all('SELECT s.*, u.name, c.name claimer FROM support_tickets s JOIN users u ON u.id = s.user_id LEFT JOIN users c ON c.id = s.claimed_by WHERE team_id = ? ORDER BY id DESC', t.id);
  const game = q.get('SELECT * FROM games WHERE team_id = ?', t.id);
  const versions = game ? q.all('SELECT * FROM game_versions WHERE game_id = ? ORDER BY version DESC', game.id) : [];
  const seeds = visibleCreativeInputs(t.event_id, me ? req.user!.id : members[0]?.id ?? 0);
  const theme_ = revealedTheme(t);
  const locked = isAfterDeadline(t) || !t.jam_start || new Date(t.jam_start) > new Date();
  const col = (s: string) => tasks.filter((x) => x.status === s);
  page(req, res, t.name, html`<a class="back" href="/panel">Panelim</a>
  <header class="team-head" style="--team:${t.color}"><div><p class="ev-meta">${t.ev}</p><h1>${t.name}</h1><p>${t.motto}</p></div>
    <div class="stack">${countdown(theme_ ? t.jam_end : t.theme_reveal_at, theme_ ? 'Teslime kalan' : 'Tema açıklanıyor')}
    <div class="theme-reveal ${theme_ ? 'open' : 'sealed'} small"><span>Tema</span><strong>${theme_ ?? '? ? ?'}</strong></div></div></header>
  ${staff && !me ? html`<p class="preview-bar">Personel görünümü: salt okunur.</p>` : ''}
  <div class="cols">
    <section class="panel"><h2>Görev panosu</h2>
      <div class="kanban" ${me ? raw('data-kanban') : ''}>${KOLON.map((s, i) => html`<div class="kcol" data-status="${s}"><h3>${tr(s)} <small>${col(s).length}</small></h3>
        ${col(s).map((x) => html`<div class="kcard" ${me ? raw('draggable="true"') : ''}><b>${x.title}</b><small>${x.who ?? 'atanmadı'}</small>
          ${me ? html`<form method="post" action="/takim/${t.id}/gorev/${x.id}" class="kmove">${csrfField(req.csrf)}
            ${i > 0 ? html`<button class="kbtn" name="status" value="${KOLON[i - 1]}" aria-label="${x.title}: ${tr(KOLON[i - 1])} sütununa taşı"><span aria-hidden="true">←</span> ${tr(KOLON[i - 1])}</button>` : ''}
            ${i < KOLON.length - 1 ? html`<button class="kbtn kbtn-ileri" name="status" value="${KOLON[i + 1]}" aria-label="${x.title}: ${tr(KOLON[i + 1])} sütununa taşı">${tr(KOLON[i + 1])} <span aria-hidden="true">→</span></button>` : ''}</form>` : ''}</div>`)}</div>`)}
      </div>
      ${me ? html`<p class="muted small kipucu">Kartları sütunlar arasında sürükleyebilir ya da oklarla taşıyabilirsin.</p>` : ''}
      ${me ? html`<form method="post" action="/takim/${t.id}/gorev" class="row gap">${csrfField(req.csrf)}<input name="title" aria-label="Görev" placeholder="Yeni görev" required maxlength="120">
        <select name="assignee" aria-label="Atanan"><option value="">Atanmadı</option>${members.map((m) => html`<option value="${m.id}">${m.name}</option>`)}</select><button class="btn btn-sm">Ekle</button></form>` : ''}
    </section>
    <aside class="stack">
      <section class="panel"><h2>Üyeler</h2><ul class="members">${members.map((m) => html`<li><b>${m.name}</b><small>${m.task || tr(m.category)}</small></li>`)}</ul>
        ${me ? html`<form method="post" action="/takim/${t.id}/profil" class="stack">${csrfField(req.csrf)}
          ${field('Takım mottosu', 'motto', { value: t.motto, attrs: 'maxlength="120"' })}${field('GitHub deposu', 'repo_url', { type: 'url', value: t.repo_url })}
          ${field('Bu oyundaki görevin', 'task', { value: me.task, attrs: 'maxlength="60"' })}<button class="btn btn-sm btn-ghost">Kaydet</button></form>` : ''}</section>
      <section class="panel"><h2>Tohumlar</h2><div class="seeds">${seeds.map((r: Row) => r.kind === 'color' ? html`<span class="seed" style="--c:${/^#[0-9a-f]{6}$/i.test(r.value) ? r.value : '#888888'}"><i></i>${r.name}</span>` : html`<span class="seed"><b>${r.value}</b><small>${r.name}</small></span>`)}</div></section>
    </aside></div>
  <div class="cols">
    <section class="panel"><h2>Oyun teslimi</h2>
      ${locked ? html`<p class="warn-text">${isAfterDeadline(t) ? 'Teslim süresi doldu; oyun bilgileri kilitlendi.' : 'Teslim, jam başladığında açılır.'}</p>` : ''}
      ${me && !locked ? html`<form method="post" action="/takim/${t.id}/oyun" class="stack">${csrfField(req.csrf)}<div class="grid2">
        ${field('Oyunun adı', 'title', { required: true, value: game?.title, attrs: 'maxlength="80"' })}${field('Tür', 'genre', { value: game?.genre, attrs: 'maxlength="40"' })}
        ${field('Motor', 'engine', { value: game?.engine, attrs: 'maxlength="40"' })}${field('Teknolojiler', 'tech', { value: game?.tech, attrs: 'maxlength="120"' })}
        ${field('Kaynak kod / GitHub', 'repo_url', { type: 'url', value: game?.repo_url ?? t.repo_url })}${field('İndirme bağlantısı', 'download_url', { type: 'url', value: game?.download_url })}
        ${field('Tanıtım videosu', 'video_url', { type: 'url', value: game?.video_url })}</div>
        ${field('Açıklama', 'description', { textarea: true, value: game?.description, attrs: 'maxlength="3000"' })}
        ${field('Oynanış talimatları', 'instructions', { textarea: true, value: game?.instructions, attrs: 'maxlength="2000"' })}
        <button class="btn">Oyun bilgilerini kaydet</button></form>` : game ? html`<dl class="facts"><div><dt>Oyun</dt><dd><a href="/oyun/${game.id}">${game.title}</a></dd></div></dl>` : ''}
      ${game ? html`<h3>Sürümler</h3>
        ${me && !locked ? html`<form method="post" action="/takim/${t.id}/surum" enctype="multipart/form-data" class="inline-form">${csrfField(req.csrf)}
          ${field('Sürüm notu', 'notes', { required: true, attrs: 'maxlength="300"' })}${field('HTML5 oyun (ZIP, kökte index.html)', 'zip', { type: 'file', attrs: 'accept=".zip,application/zip"', hint: 'İsteğe bağlı; en fazla 80 MB.' })}
          <button class="btn btn-sm" data-progress>Yeni sürüm yükle</button></form>` : ''}
        <ol class="versions">${versions.map((x) => html`<li class="${game.final_version_id === x.id ? 'final' : ''}"><b>v${x.version}</b><span>${x.notes}</span><small>${fmtDate(x.created_at)}${x.html5_dir ? ', HTML5' : ''}</small>
          ${game.final_version_id === x.id ? html`<span class="chip chip-confirmed">Jüriye sunulan</span>` : me && !locked ? html`<form method="post" action="/takim/${t.id}/final/${x.id}">${csrfField(req.csrf)}<button class="linkbtn">Jüriye sunulacak sürüm yap</button></form>` : ''}</li>`)}</ol>` : ''}
    </section>
    <aside class="stack">
      <section class="panel"><h2>Devlog</h2>${me ? html`<form method="post" action="/takim/${t.id}/devlog" class="stack">${csrfField(req.csrf)}<textarea name="body" aria-label="Devlog girdisi" placeholder="Bugün ne yaptınız?" required maxlength="2000"></textarea><button class="btn btn-sm btn-ghost">Paylaş</button></form>` : ''}
        <ul class="devlog">${logs.map((d) => html`<li><small>${d.name}, ${fmtDate(d.created_at)}</small>${para(d.body)}</li>`)}</ul></section>
      <section class="panel"><h2>Destek talepleri</h2>${me ? html`<form method="post" action="/takim/${t.id}/destek" class="stack">${csrfField(req.csrf)}<textarea name="body" aria-label="Destek talebi" placeholder="Takıldığınız konu nedir?" required maxlength="1000"></textarea><button class="btn btn-sm btn-ghost">Eğitmen çağır</button></form>` : ''}
        <ul class="tickets">${tickets.map((s) => html`<li>${chip(s.status)}<span>${s.body}</span><small>${s.name}${s.claimer ? `, ${s.claimer} ilgileniyor` : ''}</small>
          ${staff && s.status !== 'resolved' ? html`<form method="post" action="/destek/${s.id}" class="row gap">${csrfField(req.csrf)}${s.status === 'open' ? html`<button class="linkbtn" name="status" value="claimed">Üstlen</button>` : ''}<button class="linkbtn" name="status" value="resolved">Çözüldü</button></form>` : ''}</li>`)}</ul></section>
    </aside></div>`, { theme: themeOf(t.event_id) });
});

const mustBeMember = (req: any, id: number) => { const c = teamCtx(req, id); if (!c.me) throw forbidden('Yalnızca takım üyeleri düzenleyebilir.'); return c; };
member.post('/takim/:id/gorev', (req, res) => {
  const { t } = mustBeMember(req, intParam(req.params.id));
  const assignee = req.body.assignee ? Number(req.body.assignee) : null;
  if (assignee && !membership(t.id, assignee)) throw badRequest('Görev yalnızca takım üyesine atanabilir.');
  q.run('INSERT INTO team_tasks(team_id, title, assignee) VALUES (?,?,?)', t.id, v.str(req.body, 'title', 'Görev', { max: 120 }), assignee);
  res.redirect('/takim/' + t.id);
});
member.post('/takim/:id/gorev/:taskId', (req, res) => {
  const { t } = mustBeMember(req, intParam(req.params.id));
  q.run('UPDATE team_tasks SET status = ? WHERE id = ? AND team_id = ?', v.oneOf(req.body, 'status', 'Durum', ['todo', 'doing', 'done'] as const), intParam(req.params.taskId), t.id);
  res.redirect('/takim/' + t.id);
});
member.post('/takim/:id/profil', (req, res) => {
  const { t } = mustBeMember(req, intParam(req.params.id));
  q.run('UPDATE teams SET motto = ?, repo_url = ? WHERE id = ?', v.opt(req.body, 'motto', 'Motto', 120) ?? '', v.url(req.body, 'repo_url', 'Depo'), t.id);
  q.run('UPDATE team_members SET task = ? WHERE team_id = ? AND user_id = ?', v.opt(req.body, 'task', 'Görev', 60) ?? '', t.id, req.user!.id);
  res.redirect('/takim/' + t.id);
});
member.post('/takim/:id/devlog', (req, res) => {
  const { t } = mustBeMember(req, intParam(req.params.id));
  q.run('INSERT INTO devlogs(team_id, user_id, body) VALUES (?,?,?)', t.id, req.user!.id, v.str(req.body, 'body', 'Devlog', { max: 2000 }));
  res.redirect('/takim/' + t.id);
});
member.post('/takim/:id/destek', (req, res) => {
  const { t } = mustBeMember(req, intParam(req.params.id));
  q.run('INSERT INTO support_tickets(event_id, team_id, user_id, body) VALUES (?,?,?,?)', t.event_id, t.id, req.user!.id, v.str(req.body, 'body', 'Talep', { max: 1000 }));
  for (const s of q.all(`SELECT DISTINCT user_id FROM event_roles WHERE event_id = ? AND role IN ('trainer','assistant')`, t.event_id)) notify(s.user_id, `${t.name} destek istiyor`, '', `/takim/${t.id}`);
  flash(res, 'ok', 'Talebin eğitmenlere iletildi.');
  res.redirect('/takim/' + t.id);
});
member.post('/destek/:id', (req, res) => {
  const s = q.get('SELECT * FROM support_tickets WHERE id = ?', intParam(req.params.id));
  if (!s) throw notFound();
  assertEventRole(req, s.event_id, 'trainer', 'assistant', 'organizer');
  const status = v.oneOf(req.body, 'status', 'Durum', ['claimed', 'resolved'] as const);
  q.run('UPDATE support_tickets SET status = ?, claimed_by = COALESCE(claimed_by, ?) WHERE id = ?', status, req.user!.id, s.id);
  notify(s.user_id, status === 'claimed' ? 'Destek talebin üstlenildi' : 'Destek talebin çözüldü', '', `/takim/${s.team_id}`);
  res.redirect('/takim/' + s.team_id);
});
member.post('/takim/:id/oyun', (req, res) => {
  const { t } = mustBeMember(req, intParam(req.params.id));
  assertSubmissionOpen(t);
  const d = [v.str(req.body, 'title', 'Oyun adı', { max: 80 }), v.opt(req.body, 'description', 'Açıklama', 3000) ?? '', v.opt(req.body, 'genre', 'Tür', 40) ?? '',
    v.opt(req.body, 'engine', 'Motor', 40) ?? '', v.opt(req.body, 'tech', 'Teknolojiler', 120) ?? '', v.url(req.body, 'repo_url', 'Kaynak kod'),
    v.url(req.body, 'download_url', 'İndirme'), v.url(req.body, 'video_url', 'Video'), v.opt(req.body, 'instructions', 'Talimatlar', 2000) ?? ''] as const;
  q.run(`INSERT INTO games(event_id, team_id, title, description, genre, engine, tech, repo_url, download_url, video_url, instructions) VALUES (?,?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(team_id) DO UPDATE SET title=excluded.title, description=excluded.description, genre=excluded.genre, engine=excluded.engine, tech=excluded.tech,
    repo_url=excluded.repo_url, download_url=excluded.download_url, video_url=excluded.video_url, instructions=excluded.instructions`, t.event_id, t.id, ...d);
  flash(res, 'ok', 'Oyun bilgileri kaydedildi.');
  res.redirect('/takim/' + t.id);
});
member.post('/takim/:id/surum', memUpload(80 * 1024 * 1024).single('zip'), verifyCsrf, (req, res) => {
  const { t } = mustBeMember(req, intParam(req.params.id));
  const game = q.get('SELECT id FROM games WHERE team_id = ?', t.id);
  if (!game) throw badRequest('Önce oyun bilgilerini kaydedin.');
  assertSubmissionOpen(t);
  const dir = req.file ? extractGameZip(req.file.buffer) : null;
  const r = addVersion(game.id, req.user!.id, v.str(req.body, 'notes', 'Sürüm notu', { max: 300 }), dir);
  flash(res, 'ok', `v${r.version} yüklendi.`);
  res.redirect('/takim/' + t.id);
});
member.post('/takim/:id/final/:vid', (req, res) => {
  const { t } = mustBeMember(req, intParam(req.params.id));
  const game = q.get('SELECT id FROM games WHERE team_id = ?', t.id);
  if (!game) throw notFound();
  finalizeVersion(game.id, intParam(req.params.vid), req.user!.id);
  flash(res, 'ok', 'Jüriye sunulacak sürüm belirlendi.');
  res.redirect('/takim/' + t.id);
});

/* ---------- Jüri ---------- */
// Jüri listesindeki durum etiketi: genel STATUS_TR'deki 'pending' hakediş için ("Ödeme bekliyor"), burada anlamsız.
const juryChip = (status: string | null) => {
  const [cls, label] = status === 'submitted' ? ['done', 'Onaylandı'] : status === 'draft' ? ['doing', 'Taslak'] : ['open', 'Bekliyor'];
  return html`<span class="chip chip-${cls}">${label}</span>`;
};

member.get('/juri/:eventId', (req, res) => {
  const eid = intParam(req.params.eventId);
  assertEventRole(req, eid, 'jury');
  const games = q.all(`SELECT g.id, g.title, t.name team, t.color, g.final_version_id, r.status FROM games g JOIN teams t ON t.id = g.team_id
    LEFT JOIN jury_reviews r ON r.game_id = g.id AND r.jury_id = ? WHERE g.event_id = ? AND g.final_version_id IS NOT NULL ORDER BY g.title`, req.user!.id, eid);
  const done = games.filter((g) => g.status === 'submitted').length;
  page(req, res, 'Jüri', html`<a class="back" href="/panel">Panelim</a><h1>Jüri değerlendirmesi</h1>
    <div class="hud-row"><div><b>${done}/${games.length}</b><span>tamamlanan</span></div></div>${meter(done, games.length || 1, 'İlerleme')}
    <div class="games">${games.map((g) => html`<a class="game-card" href="/juri/oyun/${g.id}" style="--team:${g.color}"><b>${g.title}</b><span>${g.team}</span>${juryChip(g.status)}</a>`)}</div>
    ${games.length ? '' : empty('Henüz jüriye sunulmuş oyun yok.')}`, { theme: themeOf(eid) });
});
member.get('/juri/oyun/:id', (req, res) => {
  const g = q.get('SELECT g.*, t.name team, t.color FROM games g JOIN teams t ON t.id = g.team_id WHERE g.id = ?', intParam(req.params.id));
  if (!g) throw notFound();
  assertEventRole(req, g.event_id, 'jury');
  // Jüri, takımın kesinleştirdiği (yoksa en son) sürümü oynar.
  const ver = q.get('SELECT * FROM game_versions WHERE id = ?', g.final_version_id ?? 0) ?? q.get('SELECT * FROM game_versions WHERE game_id = ? ORDER BY version DESC LIMIT 1', g.id);
  const crit = q.all(`SELECT * FROM criteria WHERE event_id = ? AND scope = 'jury' ORDER BY weight DESC`, g.event_id);
  // Jüri yalnızca KENDİ puanlarını görür/düzenler.
  const mine = new Map(q.all('SELECT criterion_id, score FROM jury_scores WHERE game_id = ? AND jury_id = ?', g.id, req.user!.id).map((s) => [s.criterion_id, s.score]));
  const rev = q.get('SELECT * FROM jury_reviews WHERE game_id = ? AND jury_id = ?', g.id, req.user!.id);
  const locked = rev?.status === 'submitted';
  page(req, res, 'Değerlendir: ' + g.title, html`<a class="back" href="/juri/${g.event_id}">Jüri listesi</a>
    <h1>${g.title}</h1><p class="lede">${g.team}. <a href="/oyun/${g.id}" target="_blank">Oyun sayfasını aç</a></p>
    ${ver?.html5_dir ? gamePlayer(g, ver.html5_dir) : ''}
    ${locked ? html`<p class="flash flash-info">Bu değerlendirmeyi ${fmtDate(rev.submitted_at)} tarihinde onayladın; artık değiştirilemez.</p>` : ''}
    <form method="post" class="panel score-form">${csrfField(req.csrf)}
      ${crit.map((c) => html`<div class="field score"><label for="c${c.id}">${c.name} <small>ağırlık %${c.weight}</small></label>
        <input type="range" id="c${c.id}" name="c_${c.id}" min="0" max="${c.max_score}" step="0.5" value="${mine.get(c.id) ?? Math.round(c.max_score / 2)}" ${locked ? raw('disabled') : ''} data-out="o${c.id}">
        <output id="o${c.id}" class="pix">${mine.get(c.id) ?? Math.round(c.max_score / 2)}</output><small>/ ${c.max_score}</small></div>`)}
      ${field('Takıma yazılı geri bildirim', 'feedback', { textarea: true, value: rev?.feedback, attrs: `maxlength="3000" ${locked ? 'disabled' : ''}` })}
      ${locked ? '' : html`<div class="row gap"><button class="btn btn-ghost" name="act" value="draft">Taslak kaydet</button>
        <button class="btn" name="act" value="submit" data-confirm="Onaylanan değerlendirme bir daha değiştirilemez. Onaylıyor musun?">Değerlendirmeyi onayla</button></div>`}
    </form>`, { theme: themeOf(g.event_id) });
});
member.post('/juri/oyun/:id', (req, res) => {
  const id = intParam(req.params.id);
  const scores: Record<number, number> = {};
  for (const [k, val] of Object.entries(req.body)) if (k.startsWith('c_') && val !== '') scores[Number(k.slice(2))] = Number(val);
  saveReview(id, req.user!.id, scores, v.opt(req.body, 'feedback', 'Geri bildirim', 3000) ?? '', req.body.act === 'submit');
  flash(res, 'ok', req.body.act === 'submit' ? 'Değerlendirme onaylandı.' : 'Taslak kaydedildi.');
  res.redirect('/juri/oyun/' + id);
});

/* ---------- Sertifika PDF ---------- */
const FONT_CANDIDATES = ['C:/Windows/Fonts/arial.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', '/usr/share/fonts/dejavu/DejaVuSans.ttf'];
const FONT_BOLD = ['C:/Windows/Fonts/arialbd.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', '/usr/share/fonts/dejavu/DejaVuSans-Bold.ttf'];
member.get('/sertifika/:code.pdf', ah(async (req, res) => {
  const c = q.get(`SELECT c.*, u.name, e.name ev, e.year, th.primary_color, th.accent_color FROM certificates c JOIN users u ON u.id = c.user_id JOIN events e ON e.id = c.event_id
    JOIN event_themes th ON th.id = e.current_theme_id WHERE c.code = ?`, String(req.params.code));
  if (!c) throw notFound();
  if (c.user_id !== req.user!.id) assertEventRole(req, c.event_id, 'organizer');
  if (c.revoked_at) throw forbidden('Bu belge iptal edilmiş.');
  const verifyUrl = `${config.baseUrl}/dogrula?kod=${c.code}`;
  const qr = await QRCode.toBuffer(verifyUrl, { margin: 1, width: 220 });
  const doc = new PDFDocument({ size: 'A4', layout: 'landscape', margin: 50, info: { Title: c.title } });
  const reg = FONT_CANDIDATES.find(existsSync), bold = FONT_BOLD.find(existsSync);
  const ascii = (s: string) => (reg ? s : s.replace(/[çÇğĞıİöÖşŞüÜ]/g, (ch) => ({ ç: 'c', Ç: 'C', ğ: 'g', Ğ: 'G', ı: 'i', İ: 'I', ö: 'o', Ö: 'O', ş: 's', Ş: 'S', ü: 'u', Ü: 'U' } as Record<string, string>)[ch]));
  if (reg) doc.registerFont('R', reg); if (bold) doc.registerFont('B', bold);
  const R = reg ? 'R' : 'Helvetica', B = bold ? 'B' : 'Helvetica-Bold';
  res.type('application/pdf').setHeader('Content-Disposition', `attachment; filename="${c.code}.pdf"`);
  doc.pipe(res);
  const W = doc.page.width, H = doc.page.height;
  doc.rect(0, 0, W, H).fill('#eef2f7');
  for (let x = 0; x < W; x += 24) doc.moveTo(x, 0).lineTo(x, H).lineWidth(0.3).stroke('#d5dcea');
  for (let y = 0; y < H; y += 24) doc.moveTo(0, y).lineTo(W, y).lineWidth(0.3).stroke('#d5dcea');
  doc.roundedRect(30, 30, W - 60, H - 60, 18).lineWidth(4).stroke('#1b1f3b');
  doc.rect(30, 30, 18, H - 60).fill(c.primary_color);
  doc.fillColor('#1b1f3b').font(B).fontSize(14).text('JAMHANE', 80, 70);
  doc.font(R).fontSize(12).fillColor('#4a5072').text(ascii(`${c.ev}, ${c.year}`), 80, 90);
  doc.font(B).fontSize(34).fillColor('#1b1f3b').text(ascii(c.title), 80, 170, { width: W - 360 });
  doc.font(R).fontSize(16).fillColor('#4a5072').text(ascii('Bu belge,'), 80, 290);
  doc.font(B).fontSize(30).fillColor(c.primary_color).text(ascii(c.name), 80, 315);
  doc.font(R).fontSize(14).fillColor('#4a5072').text(ascii('adlı kişiye etkinliğe katkısı için verilmiştir.'), 80, 360);
  doc.image(qr, W - 260, H - 290, { width: 170 });
  doc.font(B).fontSize(11).fillColor('#1b1f3b').text(c.code, W - 260, H - 110, { width: 170, align: 'center' });
  doc.font(R).fontSize(9).fillColor('#4a5072').text(ascii('Doğrulamak için QR kodu okutun'), W - 260, H - 95, { width: 170, align: 'center' });
  doc.font(R).fontSize(11).text(ascii(`Düzenlenme: ${fmtDate(c.issued_at, false)}`), 80, H - 110);
  doc.end();
}));

/* ---------- Medya duvarı ---------- */
member.get('/duvar/:eventId', (req, res) => {
  const eid = intParam(req.params.eventId);
  const roles = assertEventRole(req, eid, 'participant', 'organizer', 'trainer', 'assistant', 'jury');
  const posts = q.all(`SELECT p.*, u.name, (SELECT COUNT(*) FROM media_likes l WHERE l.post_id = p.id) likes,
    (SELECT 1 FROM media_likes l WHERE l.post_id = p.id AND l.user_id = ?) liked, (SELECT COUNT(*) FROM media_reports r WHERE r.post_id = p.id) reports
    FROM media_posts p JOIN users u ON u.id = p.user_id WHERE p.event_id = ? AND (p.hidden = 0 OR ?) ORDER BY p.id DESC LIMIT 60`, req.user!.id, eid, roles.has('organizer') ? 1 : 0);
  const big = req.query.ekran === 'buyuk';
  page(req, res, 'Paylaşım duvarı', html`${big ? '' : html`<a class="back" href="/panel">Panelim</a>`}<div class="row between"><h1>Paylaşım duvarı</h1><a class="btn btn-sm btn-ghost" href="?ekran=${big ? '' : 'buyuk'}">${big ? 'Normal görünüm' : 'Büyük ekran modu'}</a></div>
    ${big ? '' : html`<form method="post" action="/duvar/${eid}" enctype="multipart/form-data" class="inline-form panel">${csrfField(req.csrf)}
      ${field('Fotoğraf (PNG/JPEG/WebP, en fazla 8 MB)', 'photo', { type: 'file', required: true, attrs: 'accept="image/png,image/jpeg,image/webp"' })}
      ${field('Açıklama', 'caption', { attrs: 'maxlength="200"' })}${select('Görünürlük', 'visibility', [['event', 'Yalnızca etkinlik ekibi'], ['public', 'Herkese açık (arşivde görünür)']], 'event')}
      <button class="btn btn-sm">Paylaş</button></form>`}
    <div class="wall ${big ? 'wall-big' : ''}" ${big ? raw('data-autorefresh="30"') : ''}>${posts.map((p) => html`<figure class="${p.hidden ? 'hidden-post' : ''}">
      <img src="/medya/${p.file}" alt="${p.caption || 'Etkinlik fotoğrafı'}" loading="lazy"><figcaption><b>${p.name}</b> ${p.caption}</figcaption>
      ${big ? '' : html`<div class="row gap">
        <form method="post" action="/medya/${p.id}/begen">${csrfField(req.csrf)}<button class="linkbtn" aria-pressed="${p.liked ? 'true' : 'false'}">${p.liked ? '♥' : '♡'} ${p.likes}</button></form>
        <form method="post" action="/medya/${p.id}/bildir">${csrfField(req.csrf)}<button class="linkbtn" data-confirm="Bu içeriği uygunsuz olarak bildirmek istiyor musun?">Bildir</button></form>
        ${roles.has('organizer') ? html`<form method="post" action="/medya/${p.id}/moderasyon">${csrfField(req.csrf)}<button class="linkbtn">${p.hidden ? 'Geri yayınla' : 'Gizle'}</button></form><small>${p.reports} bildirim</small>` : ''}</div>`}
    </figure>`)}</div>${posts.length ? '' : empty('İlk fotoğrafı sen paylaş.')}`, { theme: themeOf(eid), bodyClass: big ? 'bigscreen' : '' });
});
member.post('/duvar/:eventId', memUpload(8 * 1024 * 1024).single('photo'), verifyCsrf, (req, res) => {
  const eid = intParam(req.params.eventId);
  assertEventRole(req, eid, 'participant', 'organizer', 'trainer', 'assistant', 'jury');
  if (!req.file) throw badRequest('Bir fotoğraf seçin.');
  const file = storeFile(req.file.buffer, 'image', 'public');
  q.run('INSERT INTO media_posts(event_id, user_id, file, caption, visibility) VALUES (?,?,?,?,?)', eid, req.user!.id, file, v.opt(req.body, 'caption', 'Açıklama', 200) ?? '', v.oneOf(req.body, 'visibility', 'Görünürlük', ['event', 'public'] as const));
  res.redirect('/duvar/' + eid);
});
const postCtx = (req: any) => { const p = q.get('SELECT * FROM media_posts WHERE id = ?', intParam(req.params.id)); if (!p) throw notFound(); return p; };
member.post('/medya/:id/begen', (req, res) => {
  const p = postCtx(req);
  assertEventRole(req, p.event_id, 'participant', 'organizer', 'trainer', 'assistant', 'jury');
  const r = q.run('INSERT OR IGNORE INTO media_likes(post_id, user_id) VALUES (?,?)', p.id, req.user!.id);
  if (!r.changes) q.run('DELETE FROM media_likes WHERE post_id = ? AND user_id = ?', p.id, req.user!.id);
  res.redirect('/duvar/' + p.event_id);
});
member.post('/medya/:id/bildir', (req, res) => {
  const p = postCtx(req);
  q.run('INSERT OR IGNORE INTO media_reports(post_id, user_id, reason) VALUES (?,?,?)', p.id, req.user!.id, 'uygunsuz');
  // 3 bildirimde otomatik gizlenir, organizatör inceler
  if ((q.get<{ n: number }>('SELECT COUNT(*) n FROM media_reports WHERE post_id = ?', p.id)!.n) >= 3) q.run('UPDATE media_posts SET hidden = 1 WHERE id = ?', p.id);
  flash(res, 'info', 'Bildirimin moderatörlere iletildi.');
  res.redirect('/duvar/' + p.event_id);
});
member.post('/medya/:id/moderasyon', (req, res) => {
  const p = postCtx(req);
  assertEventRole(req, p.event_id, 'organizer');
  q.run('UPDATE media_posts SET hidden = 1 - hidden WHERE id = ?', p.id);
  audit(req.user!.id, 'media.moderate', 'media', p.id);
  res.redirect('/duvar/' + p.event_id);
});

export { levelMap };
