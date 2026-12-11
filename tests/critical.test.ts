// Kritik kabul testleri (şartname §26). Çalıştırma: npm test
process.env.NODE_ENV = 'test';
process.env.MAIL_MODE = 'console';
import { tmpdir } from 'node:os';
import { join as pjoin } from 'node:path';
process.env.UPLOAD_DIR = pjoin(tmpdir(), 'jamhane-test-' + process.pid);
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { rmSync, existsSync } from 'node:fs';
import { deflateRawSync } from 'node:zlib';
import type { AddressInfo } from 'node:net';

const { config } = await import('../src/config.js');
const { db, migrate, q } = await import('../src/db/index.js');
const { hashPassword, sha256 } = await import('../src/lib/security.js');
const sel = await import('../src/services/selection.js');
const camp = await import('../src/services/camp.js');
const teams = await import('../src/services/teams.js');
const jam = await import('../src/services/jam.js');
const { processOutbox } = await import('../src/lib/mail.js');
const { extractGameZip, sniff } = await import('../src/lib/files.js');
const { createApp } = await import('../src/app.js');

migrate();
const PW = await hashPassword('TestParola123');
let base = '';
let server: any;
const H = 3600_000;
const at = (ms: number) => new Date(Date.now() + ms).toISOString();

const mkUser = (email: string, name = 'Test Kişi') => q.run('INSERT INTO users(email, name, password_hash) VALUES (?,?,?)', email, name, PW).id;
const fid = q.run(`INSERT INTO faculties(name) VALUES ('Mühendislik')`).id;
const did = q.run('INSERT INTO departments(faculty_id, name) VALUES (?, ?)', fid, 'Bilgisayar').id;
function mkEvent(o: Record<string, unknown> = {}) {
  const slug = 'ev-' + Math.random().toString(36).slice(2, 8);
  const id = q.run(`INSERT INTO events(slug, name, year, status, quota_programmer, quota_designer, jam_theme, theme_reveal_at, jam_start, jam_end)
    VALUES (?, 'Test', 2026, 'published', ?, ?, ?, ?, ?, ?)`, slug, (o.qp as number) ?? 2, (o.qd as number) ?? 1, 'GIZLI-TEMA-XYZ',
    (o.reveal as string) ?? at(24 * H), (o.jamStart as string) ?? at(-H), (o.jamEnd as string) ?? at(H)).id;
  const t = q.run(`INSERT INTO event_themes(event_id, version, primary_color, accent_color, bg_color, font) VALUES (?,1,'#6c3cf0','#ffc21a','#eef2f7','Sora')`, id).id;
  q.run('UPDATE events SET current_theme_id = ? WHERE id = ?', t, id);
  return { id, slug };
}
let seq = 0;
function mkApp(eventId: number, cat = 'programmer', verified = 1) {
  seq++;
  return q.run(`INSERT INTO applications(event_id, full_name, student_no, phone, email, faculty_id, department_id, grade_year, gpa, category, transcript_file, email_verified)
    VALUES (?,?,?,?,?,?,?,2,3.1,?,?,?)`, eventId, 'Aday ' + seq, String(300000000 + seq), '05551112233', `a${seq}@ogr.balikesir.edu.tr`, fid, did, cat, 'x.pdf', verified).id;
}
const admin = mkUser('admin@test.local', 'Admin');
q.run('UPDATE users SET is_admin = 1 WHERE id = ?', admin);

async function login(email: string, pw = 'TestParola123') {
  const r0 = await fetch(base + '/giris');
  const anon = r0.headers.getSetCookie().find((c) => c.startsWith('jh_csrf='))!.split(';')[0];
  const csrf = anon.split('=')[1];
  const r = await fetch(base + '/giris', { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded', cookie: anon }, body: new URLSearchParams({ email, password: pw, _csrf: csrf }) });
  const sess = r.headers.getSetCookie().find((c) => c.startsWith('jh='));
  return sess ? sess.split(';')[0] : null;
}

before(async () => {
  server = createApp().listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  config.baseUrl = base;
});
after(() => {
  server?.close();
  db.close();
  for (const s of ['', '-wal', '-shm']) if (existsSync(config.dbPath + s)) rmSync(config.dbPath + s);
  rmSync(config.uploadDir, { recursive: true, force: true });
});

test('01 mükerrer başvuru veritabanı seviyesinde engellenir', () => {
  const e = mkEvent();
  mkApp(e.id);
  const dup = () => q.run(`INSERT INTO applications(event_id, full_name, student_no, phone, email, faculty_id, department_id, grade_year, gpa, category, transcript_file)
    VALUES (?, 'X', ?, '05551112233', 'yeni@ogr.balikesir.edu.tr', ?, ?, 2, 3, 'programmer', 'x.pdf')`, e.id, String(300000000 + seq), fid, did);
  assert.throws(dup, /UNIQUE/);
});

test('02 son kontenjan için iki eş zamanlı kabul kotayı aşmaz', async () => {
  const e = mkEvent({ qp: 1 });
  const a = mkApp(e.id), b = mkApp(e.id);
  const results = await Promise.allSettled([Promise.resolve().then(() => sel.acceptApplication(a, admin)), Promise.resolve().then(() => sel.acceptApplication(b, admin))]);
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
  const n = q.get<{ n: number }>(`SELECT COUNT(*) n FROM applications WHERE event_id = ? AND status = 'accepted'`, e.id)!.n;
  assert.equal(n, 1);
});

test('03 önceki yıllarda reddedilen aday tanınır ve önceliklendirilir', () => {
  const old = mkEvent();
  const oldApp = mkApp(old.id);
  q.run(`UPDATE applications SET status = 'rejected' WHERE id = ?`, oldApp);
  const no = q.get('SELECT student_no FROM applications WHERE id = ?', oldApp)!.student_no;
  const e = mkEvent();
  assert.equal(sel.priorRejections(no, e.id), 1);
});

test('04 e-posta hatasında kabul kaydı korunur ve tekrar gönderilir', async () => {
  const e = mkEvent();
  const a = mkApp(e.id);
  config.mailMode = 'fail';
  sel.acceptApplication(a, admin);
  await processOutbox();
  assert.equal(q.get('SELECT status FROM applications WHERE id = ?', a)!.status, 'accepted');
  const m = q.get(`SELECT * FROM email_outbox WHERE subject LIKE '%kabul%' ORDER BY id DESC LIMIT 1`)!;
  assert.equal(m.status, 'failed');
  config.mailMode = 'console';
  q.run(`UPDATE email_outbox SET next_attempt_at = datetime('now') WHERE id = ?`, m.id);
  await processOutbox();
  assert.equal(q.get('SELECT status FROM email_outbox WHERE id = ?', m.id)!.status, 'sent');
});

test('05 tek kullanımlık aktivasyon bağlantısı yeniden kullanılamaz', async () => {
  const u = mkUser('act@test.local');
  const tok = 'tok-' + Math.random().toString(36).slice(2);
  q.run(`INSERT INTO auth_tokens(user_id, purpose, token_hash, expires_at) VALUES (?, 'activate', ?, datetime('now','+1 hour'))`, u, sha256(tok));
  const r0 = await fetch(base + '/giris');
  const anon = r0.headers.getSetCookie().find((c) => c.startsWith('jh_csrf='))!.split(';')[0];
  const post = () => fetch(base + '/aktivasyon/' + tok, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded', cookie: anon }, body: new URLSearchParams({ password: 'YeniParola2026', _csrf: anon.split('=')[1] }) });
  assert.equal((await post()).status, 302);
  const second = await post();
  assert.notEqual(second.status, 302);
  assert.equal((await fetch(base + '/aktivasyon/' + tok)).status, 410);
});

test('06 başkasının transkriptine erişim engellenir (IDOR)', async () => {
  const e = mkEvent();
  const owner = mkUser('owner@ogr.balikesir.edu.tr'), other = mkUser('other@ogr.balikesir.edu.tr');
  const a = mkApp(e.id);
  q.run('UPDATE applications SET user_id = ? WHERE id = ?', owner, a);
  const ck = await login('other@ogr.balikesir.edu.tr');
  const r = await fetch(`${base}/dosya/transkript/${a}`, { headers: { cookie: ck! } });
  assert.equal(r.status, 403);
  void other;
});

test('07 yetkisiz etkinliğin organizatör paneline erişim engellenir', async () => {
  const e = mkEvent();
  mkUser('stranger@test.local');
  const ck = await login('stranger@test.local');
  assert.equal((await fetch(`${base}/org/${e.id}`, { headers: { cookie: ck! } })).status, 403);
});

test('08 CSRF belirteci olmayan POST reddedilir', async () => {
  mkUser('csrf@test.local');
  const ck = await login('csrf@test.local');
  const r = await fetch(`${base}/profil`, { method: 'POST', redirect: 'manual', headers: { cookie: ck!, 'content-type': 'application/x-www-form-urlencoded' }, body: 'name=Hacker' });
  assert.equal(r.status, 403);
});

test('09 süresi dolmuş QR ve mükerrer yoklama reddedilir', () => {
  const e = mkEvent();
  const u = mkUser('qr@test.local');
  q.run(`INSERT INTO event_roles VALUES (?, ?, 'participant')`, u, e.id);
  const t = q.run('INSERT INTO trainings(event_id, title, starts_at, planned_minutes) VALUES (?,?,?,60)', e.id, 'T', at(0)).id;
  const expired = camp.qrToken(t, -5);
  assert.throws(() => camp.checkIn(expired, u), /süresi doldu/);
  const tampered = camp.qrToken(t, 60).replace(/\.\d+\./, `.${Math.floor(Date.now() / 1000) + 9999}.`);
  assert.throws(() => camp.checkIn(tampered, u), /Geçersiz/);
  const ok = camp.qrToken(t, 60);
  camp.checkIn(ok, u);
  assert.throws(() => camp.checkIn(ok, u), /zaten/);
});

test('10 yetersiz tasarımcıda tutarsız takım üretilmez', () => {
  const m = Array.from({ length: 16 }, (_, i) => ({ user_id: i + 1, name: 'P' + i, category: 'programmer' as const }))
    .concat(Array.from({ length: 7 }, (_, i) => ({ user_id: 100 + i, name: 'D' + i, category: 'designer' as any })));
  assert.throws(() => teams.planTeams(m, { teamCount: 8, programmers: 2, designers: 1 }, 1), /Yetersiz tasarımcı/);
  m.push({ user_id: 200, name: 'D7', category: 'designer' as any });
  const plan = teams.planTeams(m, { teamCount: 8, programmers: 2, designers: 1 }, 7);
  for (const t of plan) {
    assert.equal(t.members.filter((x) => x.category === 'programmer').length, 2);
    assert.equal(t.members.filter((x) => x.category === 'designer').length, 1);
  }
  assert.deepEqual(teams.planTeams(m, { teamCount: 8, programmers: 2, designers: 1 }, 7), plan, 'aynı seed aynı plan');
});

test('11 yarışma teması erken okunamaz', async () => {
  const e = mkEvent({ reveal: at(5 * H) });
  q.run(`UPDATE events SET phase = 'jam' WHERE id = ?`, e.id);
  const html = await (await fetch(`${base}/e/${e.slug}`)).text();
  assert.ok(!html.includes('GIZLI-TEMA-XYZ'));
  q.run('UPDATE events SET theme_reveal_at = ? WHERE id = ?', at(-1000), e.id);
  assert.ok((await (await fetch(`${base}/e/${e.slug}`)).text()).includes('GIZLI-TEMA-XYZ'));
});

test('12 ayrılan üyenin takım alanı yetkisi kaldırılır', async () => {
  const e = mkEvent();
  const u = mkUser('leaver@test.local'), u2 = mkUser('stay@test.local');
  for (const x of [u, u2]) q.run(`INSERT INTO event_roles VALUES (?, ?, 'participant')`, x, e.id);
  const t = q.run(`INSERT INTO teams(event_id, name) VALUES (?, 'A')`, e.id).id;
  q.run(`INSERT INTO team_members(team_id, event_id, user_id, category) VALUES (?,?,?, 'programmer'), (?,?,?, 'designer')`, t, e.id, u, t, e.id, u2);
  const ck = await login('leaver@test.local');
  assert.equal((await fetch(`${base}/takim/${t}`, { headers: { cookie: ck! } })).status, 200);
  teams.moveMember(e.id, admin, u, null, 'Etkinlikten ayrıldı');
  assert.equal((await fetch(`${base}/takim/${t}`, { headers: { cookie: ck! } })).status, 403);
});

test('13 süre sonrası teslim engellenir', () => {
  const e = mkEvent({ jamStart: at(-3 * H), jamEnd: at(-H) });
  const u = mkUser('late@test.local');
  const t = q.run(`INSERT INTO teams(event_id, name) VALUES (?, 'B')`, e.id).id;
  const g = q.run(`INSERT INTO games(event_id, team_id, title) VALUES (?,?, 'Oyun')`, e.id, t).id;
  assert.throws(() => jam.addVersion(g, u, 'geç', null), /süresi doldu/);
});

test('14-15 başka jürinin puanı değiştirilemez; onaylı puan kilitlidir; hatalı ağırlık reddedilir', () => {
  assert.throws(() => jam.validateWeights([50, 30, 30]), /toplamı 100/);
  assert.throws(() => jam.validateWeights([50, -10, 60]), /pozitif/);
  const e = mkEvent();
  const j1 = mkUser('j1@test.local'), outsider = mkUser('j2@test.local');
  q.run(`INSERT INTO event_roles VALUES (?, ?, 'jury')`, j1, e.id);
  const c = q.run(`INSERT INTO criteria(event_id, scope, name, weight, max_score) VALUES (?, 'jury', 'Oynanış', 100, 10)`, e.id).id;
  const t = q.run(`INSERT INTO teams(event_id, name) VALUES (?, 'C')`, e.id).id;
  const g = q.run(`INSERT INTO games(event_id, team_id, title) VALUES (?,?, 'G')`, e.id, t).id;
  assert.throws(() => jam.saveReview(g, outsider, { [c]: 9 }, '', true), /jürisi değil/);
  jam.saveReview(g, j1, { [c]: 7 }, 'iyi', true);
  assert.throws(() => jam.saveReview(g, j1, { [c]: 10 }, '', true), /değiştirilemez/);
  assert.throws(() => q.run('UPDATE jury_scores SET score = 1 WHERE game_id = ?', g), /locked/); // DB tetikleyicisi
  assert.throws(() => jam.saveReview(g, j1, { [c]: 11 }, '', false));
});

test('16-17 onaylı hakediş tarife değişiminde korunur; düzeltme denetlenir', () => {
  const e = mkEvent();
  const tr = mkUser('trainer@test.local');
  q.run(`INSERT INTO rates(event_id, role, hourly_kurus) VALUES (?, 'trainer', 100000)`, e.id);
  const t = q.run('INSERT INTO trainings(event_id, title, starts_at, planned_minutes) VALUES (?,?,?,120)', e.id, 'T', at(-H)).id;
  q.run(`INSERT INTO training_staff VALUES (?, ?, 'trainer')`, t, tr);
  camp.approveDuration(t, 90, admin);
  const p = q.get('SELECT * FROM payouts WHERE training_id = ?', t)!;
  assert.equal(p.amount_kurus, 150000);
  q.run(`INSERT INTO rates(event_id, role, hourly_kurus) VALUES (?, 'trainer', 999900)`, e.id);
  assert.equal(q.get('SELECT amount_kurus FROM payouts WHERE id = ?', p.id)!.amount_kurus, 150000);
  assert.throws(() => camp.approveDuration(t, 200, admin), /zaten onaylandı/);
  assert.throws(() => camp.adjustPayout(p.id, 60, '', admin), /gerekçe/);
  camp.adjustPayout(p.id, 60, 'Ders erken bitti', admin);
  assert.equal(q.get('SELECT amount_kurus FROM payouts WHERE id = ?', p.id)!.amount_kurus, 100000);
  assert.equal(q.get<{ n: number }>('SELECT COUNT(*) n FROM payout_adjustments WHERE payout_id = ?', p.id)!.n, 1);
});

test('18 başka kişinin ücreti okunamaz', async () => {
  const ck = await login('j2@test.local');
  const html = await (await fetch(`${base}/hakedis`, { headers: { cookie: ck! } })).text();
  assert.ok(!html.includes('1.000,00'), 'başka eğitmenin tutarı sızmamalı');
});

test('19 zararlı/izinsiz dosya reddedilir', () => {
  assert.throws(() => sniff(Buffer.from('MZ\x90\x00 fake exe'), 'pdf'), /PDF/);
  assert.throws(() => sniff(Buffer.from('%PDF-1.4 /JavaScript (app.alert(1))'), 'pdf'), /etkin içerik/);
  // zip slip
  const zip = mkZip([['../../evil.html', '<script>x</script>'], ['index.html', 'ok']]);
  assert.throws(() => extractGameZip(zip), /güvenli olmayan/);
  assert.throws(() => extractGameZip(mkZip([['index.html', 'x'], ['run.exe', 'MZ']])), /İzin verilmeyen/);
  assert.ok(extractGameZip(mkZip([['index.html', '<h1>ok</h1>'], ['js/game.js', 'let a=1']])));
});

test('20 yeni görsel tema eski temayı etkilemez', () => {
  const e = mkEvent();
  const old = q.get('SELECT * FROM event_themes WHERE event_id = ?', e.id)!;
  const n = q.run(`INSERT INTO event_themes(event_id, version, primary_color, accent_color, bg_color, font) VALUES (?,2,'#000000','#111111','#222222','Rubik')`, e.id).id;
  q.run('UPDATE events SET current_theme_id = ? WHERE id = ?', n, e.id);
  assert.deepEqual(q.get('SELECT * FROM event_themes WHERE id = ?', old.id), old);
});

test('21 GitHub kesintisinde sistem çalışmaya devam eder', async () => {
  const e = mkEvent();
  const a = mkApp(e.id);
  q.run(`UPDATE applications SET github = 'https://github.com/someone' WHERE id = ?`, a);
  const orig = globalThis.fetch;
  globalThis.fetch = (async () => { throw new Error('ECONNRESET'); }) as any;
  try {
    const r = await sel.fetchGithub(a);
    assert.equal(r.ok, false);
    assert.match(r.msg, /yanıt vermiyor/);
  } finally { globalThis.fetch = orig; }
});

test('22 iptal edilen belge geçersiz görünür', async () => {
  const e = mkEvent();
  const u = mkUser('cert@test.local');
  q.run(`INSERT INTO certificates(code, event_id, user_id, kind, title, revoked_at, revoke_reason) VALUES ('JH-TESTREVOK', ?, ?, 'participant', 'Belge', datetime('now'), 'test')`, e.id, u);
  const html = await (await fetch(`${base}/dogrula?kod=JH-TESTREVOK`)).text();
  assert.match(html, /iptal edilmiş, geçersizdir/);
});

test('23 HTML5 oyun ayrı origin ve sandbox iframe ile yüklenir', async () => {
  const e = mkEvent();
  const t = q.run(`INSERT INTO teams(event_id, name) VALUES (?, 'D')`, e.id).id;
  const g = q.run(`INSERT INTO games(event_id, team_id, title, published) VALUES (?,?, 'Html5', 1)`, e.id, t).id;
  const v = q.run(`INSERT INTO game_versions(game_id, version, html5_dir, created_by) VALUES (?, 1, 'abc', ?)`, g, admin).id;
  q.run('UPDATE games SET final_version_id = ? WHERE id = ?', v, g);
  const html = await (await fetch(`${base}/oyun/${g}`)).text();
  assert.match(html, /sandbox="allow-scripts allow-pointer-lock"/);
  assert.ok(!/allow-same-origin/.test(html));
  assert.ok(html.includes(config.gamesOrigin));
  assert.notEqual(new URL(config.gamesOrigin).origin, new URL(base).origin);
});

test('24 eş zamanlı oylar tutarlı kalır (kişi başı tek oy)', async () => {
  const e = mkEvent();
  const t = q.run(`INSERT INTO teams(event_id, name) VALUES (?, 'E')`, e.id).id;
  const g = q.run(`INSERT INTO games(event_id, team_id, title, published) VALUES (?,?, 'Votable', 1)`, e.id, t).id;
  const voters = Array.from({ length: 20 }, (_, i) => mkUser(`voter${i}@test.local`));
  const tries = voters.flatMap((u) => [u, u, u]).map((u) => Promise.resolve().then(() => jam.castVote(e.id, g, u)));
  const r = await Promise.allSettled(tries);
  assert.equal(r.filter((x) => x.status === 'fulfilled').length, 20);
  assert.equal(q.get<{ n: number }>('SELECT COUNT(*) n FROM votes WHERE event_id = ?', e.id)!.n, 20);
});

test('giriş hız sınırı: 5 başarısız denemeden sonra doğru parola da reddedilir', async () => {
  mkUser('brute@test.local');
  for (let i = 0; i < 5; i++) assert.equal(await login('brute@test.local', 'yanlis' + i), null);
  assert.equal(await login('brute@test.local'), null);
});

/* ---------- Ek özellikler: skor tablosu, oyun galerisi, salon ekranı ---------- */
const scores = await import('../src/services/scores.js');
const { keyHints } = await import('../src/lib/player.js');

function mkGame(published = 1, title = 'Skorlu') {
  const e = mkEvent();
  const t = q.run(`INSERT INTO teams(event_id, name, color) VALUES (?, 'Skor Takımı', '#19b37a')`, e.id).id;
  const g = q.run(`INSERT INTO games(event_id, team_id, title, genre, published) VALUES (?,?,?, 'Bulmaca', ?)`, e.id, t, title, published).id;
  const v = q.run(`INSERT INTO game_versions(game_id, version, html5_dir, created_by) VALUES (?, 1, 'skor', ?)`, g, admin).id;
  q.run('UPDATE games SET final_version_id = ? WHERE id = ?', v, g);
  return { e, g };
}
const csrfFrom = async (cookie: string, path = '/panel') => (await (await fetch(base + path, { headers: { cookie } })).text()).match(/name="_csrf" value="([^"]+)"/)![1];

test('skor tablosu yalnızca en iyi skoru tutar, geçersiz skoru ve yayında olmayan oyunu reddeder', () => {
  const { g } = mkGame();
  const u = mkUser('skorcu@test.local', 'Ayşe Nur Demir');
  const t0 = Date.now();
  assert.deepEqual(scores.submitScore(g, u, 120, t0), { best: 120, improved: true });
  assert.deepEqual(scores.submitScore(g, u, 80, t0 + 5000), { best: 120, improved: false });
  assert.equal(scores.submitScore(g, u, 300, t0 + 500).improved, false, 'çok sık gönderim yok sayılır');
  assert.deepEqual(scores.submitScore(g, u, 300, t0 + 5000), { best: 300, improved: true });
  for (const bad of [-1, 1.5, 'abc', 2e9, null]) assert.throws(() => scores.submitScore(g, u, bad, t0 + 9000), /Geçersiz skor/);
  const draft = mkGame(0, 'Taslak oyun');
  assert.throws(() => scores.submitScore(draft.g, u, 10), /bulunamadı/);
  const top = scores.topScores(g, u);
  assert.equal(top.length, 1);
  assert.deepEqual(top[0], { name: 'Ayşe Nur D.', score: 300, me: true });
});

test('skor gönderimi giriş ve CSRF belirteci ister', async () => {
  const { g } = mkGame();
  const anon = await fetch(`${base}/oyun/${g}/skor`, { method: 'POST', redirect: 'manual', body: new URLSearchParams({ score: '5' }) });
  assert.ok(anon.status === 403 || anon.status === 302 || anon.status === 401);
  mkUser('skor2@test.local');
  const cookie = (await login('skor2@test.local'))!;
  const noCsrf = await fetch(`${base}/oyun/${g}/skor`, { method: 'POST', redirect: 'manual', headers: { cookie }, body: new URLSearchParams({ score: '5' }) });
  assert.equal(noCsrf.status, 403);
  const csrf = await csrfFrom(cookie);
  const ok = await fetch(`${base}/oyun/${g}/skor`, { method: 'POST', headers: { cookie, 'x-csrf-token': csrf }, body: new URLSearchParams({ score: '42' }) });
  assert.equal(ok.status, 200);
  const body = await ok.json();
  assert.equal(body.best, 42);
  assert.equal(body.top[0].score, 42);
  assert.match(await (await fetch(`${base}/oyun/${g}`, { headers: { cookie } })).text(), /data-score-url="\/oyun\/\d+\/skor"/);
});

test('oyun galerisi yalnızca yayındaki oyunları listeler ve türe göre süzer', async () => {
  const pub = mkGame(1, 'Galeri Yayında');
  mkGame(0, 'Galeri Gizli');
  const html = await (await fetch(`${base}/oyunlar?q=Galeri`)).text();
  assert.ok(html.includes('Galeri Yayında'));
  assert.ok(!html.includes('Galeri Gizli'));
  assert.ok(!(await (await fetch(`${base}/oyunlar?q=Galeri&tur=Platform`)).text()).includes('Galeri Yayında'));
  assert.ok(html.includes(`/oyun/${pub.g}`));
});

test('salon ekranı yalnızca organizatöre açıktır ve temayı açıklanmadan göstermez', async () => {
  const { e } = mkGame();
  const org = mkUser('salon@test.local');
  q.run(`INSERT INTO event_roles(user_id, event_id, role) VALUES (?, ?, 'organizer')`, org, e.id);
  mkUser('meraklı@test.local');
  const other = (await login('meraklı@test.local'))!;
  assert.equal((await fetch(`${base}/org/${e.id}/canli`, { headers: { cookie: other } })).status, 403);
  const cookie = (await login('salon@test.local'))!;
  const r = await fetch(`${base}/org/${e.id}/canli`, { headers: { cookie } });
  assert.equal(r.status, 200);
  const html = await r.text();
  assert.ok(html.includes('Skor Takımı'));
  assert.ok(!html.includes('GIZLI-TEMA-XYZ'), 'tema açıklanma zamanından önce görünmez');
});

test('tuş kılavuzu oyun talimatından çıkarılır', () => {
  assert.deepEqual(keyHints('Ok tuşlarıyla yürü, boşlukla zıpla'), ['←', '↑', '↓', '→', 'Boşluk']);
  assert.deepEqual(keyHints(null), []);
});

// Basit ZIP oluşturucu (test için)
test('30 ana sayfanın ağır hareket paketleri ilk yüklemede indirilmez', async () => {
  const body = await (await fetch(`${base}/`)).text();
  assert.doesNotMatch(body, /<script[^>]+\/static\/fx\//);
  for (const name of ['hareket', 'sahne', 'lottie']) assert.match(body, new RegExp(`data-fx-${name}="/static/fx/${name}\\.min\\.js`));
});

test('29 statik dosya adresleri içerik özetiyle sürümlenir (eski önbellek kalmaz)', async () => {
  const body = await (await fetch(`${base}/`)).text();
  assert.match(body, /\/static\/app\.css\?v=[0-9a-f]{10}"/);
  assert.match(body, /\/static\/app\.js\?v=[0-9a-f]{10}"/);
  const css = body.match(/\/static\/app\.css\?v=[0-9a-f]{10}/)![0];
  assert.equal((await fetch(`${base}${css}`)).status, 200);
});

function mkZip(files: Array<[string, string]>): Buffer {
  const locals: Buffer[] = [], centrals: Buffer[] = [];
  let off = 0;
  for (const [name, content] of files) {
    const data = Buffer.from(content), comp = deflateRawSync(data), nb = Buffer.from(name);
    const lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(8, 8);
    lh.writeUInt32LE(comp.length, 18); lh.writeUInt32LE(data.length, 22); lh.writeUInt16LE(nb.length, 26);
    const ch = Buffer.alloc(46); ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(8, 10);
    ch.writeUInt32LE(comp.length, 20); ch.writeUInt32LE(data.length, 24); ch.writeUInt16LE(nb.length, 28); ch.writeUInt32LE(off, 42);
    locals.push(lh, nb, comp); centrals.push(ch, nb);
    off += 30 + nb.length + comp.length;
  }
  const cd = Buffer.concat(centrals);
  const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(off, 16);
  return Buffer.concat([...locals, cd, end]);
}
