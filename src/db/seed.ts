/**
 * Sentetik demo verisi (gerçek öğrenci verisi YOKTUR). Çalıştırma: npm run seed
 * Üç etkinlik: başvurusu açık (2027), yarışma aşamasında (2026), tamamlanmış ve arşivlenmiş (2025) + bir taslak.
 */
import { rmSync, mkdirSync, writeFileSync, existsSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes } from 'node:crypto';
import { config, isProd } from '../config.js';

for (const suffix of ['', '-wal', '-shm']) if (existsSync(config.dbPath + suffix)) rmSync(config.dbPath + suffix);
const { db, migrate, q, tx } = await import('./index.js');
const { hashPassword } = await import('../lib/security.js');
const { DIRS } = await import('../lib/files.js');
const { planTeams } = await import('../services/teams.js');
const { certCode } = await import('../services/jam.js');
migrate();

// Canlıda bilinen bir parola kullanılmaz: DEMO_PAROLA verilmemişse rastgele üretilir ve sonda bir kez yazılır.
const demoParola = process.env.DEMO_PAROLA || (isProd ? randomBytes(12).toString('base64url') + '7a' : 'Jamhane2026!');
const PW = await hashPassword(demoParola);
const H = 3600_000, D = 24 * H;
const at = (ms: number) => new Date(Date.now() + ms).toISOString();

// Demo HTML5 oyunları (src/db/demo-games/*.html) oyun sandbox klasörüne, yüklenmiş bir sürüm gibi kurulur.
const GAMES_SRC = join(dirname(fileURLToPath(import.meta.url)), 'demo-games');
const installGame = (file: string) => {
  const dir = randomBytes(12).toString('hex');
  mkdirSync(join(DIRS.games, dir), { recursive: true });
  writeFileSync(join(DIRS.games, dir, 'index.html'), readFileSync(join(GAMES_SRC, file)));
  return dir;
};

// Sahte ama gerçekçi PDF (geçerli PDF imzası)
const pdf = () => {
  const name = randomBytes(16).toString('hex') + '.pdf';
  writeFileSync(join(DIRS.private, name), '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[]/Count 0>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF');
  return name;
};

tx(() => {
  /* Fakülte / bölüm */
  const FAC: Record<string, string[]> = {
    'Mühendislik Fakültesi': ['Bilgisayar Mühendisliği', 'Elektrik-Elektronik Mühendisliği', 'Endüstri Mühendisliği'],
    'Fen-Edebiyat Fakültesi': ['Matematik', 'Fizik'],
    'Güzel Sanatlar Fakültesi': ['Grafik Tasarımı', 'Resim'],
    'Necatibey Eğitim Fakültesi': ['Bilgisayar ve Öğretim Teknolojileri Eğitimi'],
    'İktisadi ve İdari Bilimler Fakültesi': ['Yönetim Bilişim Sistemleri'],
  };
  for (const [f, deps] of Object.entries(FAC)) {
    const fid = q.run('INSERT INTO faculties(name) VALUES (?)', f).id;
    for (const d of deps) q.run('INSERT INTO departments(faculty_id, name) VALUES (?,?)', fid, d);
  }
  const deps = q.all('SELECT id, faculty_id, name FROM departments');

  /* Personel */
  const user = (email: string, name: string, admin = 0) => q.run('INSERT INTO users(email, name, password_hash, is_admin) VALUES (?,?,?,?)', email, name, PW, admin).id;
  const admin = user('admin@jamhane.test', 'Sistem Yöneticisi', 1);
  const orgA = user('organizator@jamhane.test', 'Deniz Aksoy');
  const orgB = user('organizator2@jamhane.test', 'Ece Karaman');
  const tr1 = user('egitmen@jamhane.test', 'Mert Yalçın');
  const tr2 = user('egitmen2@jamhane.test', 'Selin Ergün');
  const as1 = user('yardimci@jamhane.test', 'Kaan Demirtaş');
  const j1 = user('juri@jamhane.test', 'Prof. Dr. Ayla Toprak');
  const j2 = user('juri2@jamhane.test', 'Bora Çelik');

  /* Öğrenciler (sentetik) */
  const FIRST = ['Ada', 'Arda', 'Berk', 'Cansu', 'Doruk', 'Elif', 'Emir', 'Defne', 'Kerem', 'Lara', 'Mina', 'Onur', 'Pelin', 'Rüzgar', 'Sarp', 'Tuana', 'Umut', 'Yağmur', 'Zeynep', 'Alp', 'Bade', 'Cem', 'Duru', 'Efe', 'Göktuğ', 'Irmak', 'Kuzey', 'Nehir', 'Ozan', 'Su'];
  const LAST = ['Yıldız', 'Kaya', 'Şahin', 'Demir', 'Öztürk', 'Aydın', 'Arslan', 'Doğan', 'Kılıç', 'Aslan', 'Çetin', 'Koç', 'Kurt', 'Özdemir', 'Polat', 'Erdem', 'Güneş', 'Tekin', 'Ünal', 'Bulut'];
  const students = Array.from({ length: 30 }, (_, i) => {
    const name = `${FIRST[i]} ${LAST[(i * 7) % LAST.length]}`;
    const email = `p${i + 1}@ogr.balikesir.edu.tr`;
    return { id: user(email, name), name, email, no: String(202110000 + i * 37), i };
  });

  /* Etkinlik yardımcıları */
  const ev = (o: Record<string, unknown>, theme: [string, string, string, string, string, string], tagline: string) => {
    const cols = Object.keys(o);
    const id = q.run(`INSERT INTO events(${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`, ...(Object.values(o) as any[])).id;
    const tid = q.run('INSERT INTO event_themes(event_id, version, primary_color, accent_color, bg_color, font, layout, pattern, tagline) VALUES (?,1,?,?,?,?,?,?,?)', id, ...theme, tagline).id;
    q.run('UPDATE events SET current_theme_id = ? WHERE id = ?', tid, id);
    return id;
  };
  const role = (u: number, e: number, r: string) => q.run('INSERT OR IGNORE INTO event_roles(user_id, event_id, role) VALUES (?,?,?)', u, e, r);
  const criteria = (e: number) => {
    for (const [n, w] of [['Teknik yetkinlik', 35], ['Portfolyo / önceki işler', 25], ['Motivasyon', 20], ['Takım çalışmasına yatkınlık', 20]] as const) q.run(`INSERT INTO criteria(event_id, scope, name, weight, max_score) VALUES (?, 'application', ?, ?, 10)`, e, n, w);
    for (const [n, w] of [['Temaya uygunluk', 25], ['Oynanış', 30], ['Görsel ve ses', 20], ['Teknik uygulama', 15], ['Özgünlük', 10]] as const) q.run(`INSERT INTO criteria(event_id, scope, name, weight, max_score) VALUES (?, 'jury', ?, ?, 10)`, e, n, w);
  };
  const DESC = 'Balıkesir Üniversitesi öğrencileri için iki haftalık oyun geliştirme kampı ve ardından 48 saatlik game jam. Kampta Unity, Godot, piksel sanat ve oyun tasarımı eğitimleri alırsın; jamde rastgele kurulan takımınla sıfırdan bir oyun çıkarırsın.';
  const RULES = 'Oyunlar jam süresi içinde geliştirilmelidir. Hazır varlıklar lisansına uygun kullanılabilir ve teslimde belirtilmelidir. Her takım tek bir oyun teslim eder. Jüri kararları kesindir.';

  const apply = (e: number, s: typeof students[number], cat: string, status: string, extra: Record<string, any> = {}) => {
    const d = deps[s.i % deps.length];
    return q.run(`INSERT INTO applications(event_id, user_id, full_name, student_no, phone, email, faculty_id, department_id, grade_year, gpa, category, transcript_file,
      github, portfolio, experience, tools, motivation, email_verified, status, prior_rejections, created_at, accepted_at, confirm_deadline)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,1,?,?,?,?,?)`, e, s.id, s.name, s.no, '05' + String(300000000 + s.i * 7919).slice(0, 9), s.email, d.faculty_id, d.id,
      (s.i % 4) + 1, Math.round((2.2 + ((s.i * 37) % 18) / 10) * 100) / 100, cat, pdf(),
      s.i % 3 === 0 ? `https://github.com/jamhane-demo-${s.i}` : null, s.i % 4 === 0 ? 'https://example.com/portfolyo' : null,
      s.i % 2 ? 'Okul projesi olarak iki küçük platform oyunu yaptım.' : null, cat === 'programmer' ? 'Unity, C#, Godot' : 'Aseprite, Figma, Blender',
      'Ekip içinde gerçek bir oyun çıkarmayı deneyimlemek istiyorum.', status, extra.prior ?? 0, extra.created ?? at(-20 * D), extra.accepted ?? null, extra.deadline ?? null).id;
  };

  /* ========== 3) Tamamlanmış ve arşivlenmiş: 2025 ========== */
  const e25 = ev({ slug: 'yaz-kampi-2025', name: 'BAÜN Oyun Kampı 2025', year: 2025, description: DESC, rules: RULES, location: 'Çağış Yerleşkesi, Mühendislik Fakültesi', contact: 'oyunkampi@balikesir.edu.tr',
    status: 'archived', phase: 'completed', app_open: at(-400 * D), app_close: at(-380 * D), training_start: at(-370 * D), jam_start: at(-356 * D), theme_reveal_at: at(-356 * D),
    jam_end: at(-354 * D), results_at: at(-353 * D), jam_theme: 'Gölgeler canlanıyor', quota_programmer: 6, quota_designer: 3, team_count: 3, team_programmers: 2, team_designers: 1 },
    ['#19b37a', '#ffc21a', '#e9f3ee', 'Unbounded', 'poster', 'grid'], 'Üç takım, üç oyun, bir yaz.');
  criteria(e25);
  role(orgA, e25, 'organizer'); role(tr1, e25, 'trainer'); role(as1, e25, 'assistant'); role(j1, e25, 'jury');
  const s25 = students.slice(0, 12);
  s25.forEach((s, k) => {
    const cat = k < 8 ? 'programmer' : 'designer';
    const ok = (cat === 'programmer' && k < 6) || (cat === 'designer' && k < 11);
    apply(e25, s, cat, ok ? 'confirmed' : 'rejected', { created: at(-390 * D) });
    if (ok) role(s.id, e25, 'participant');
  });
  const parts25 = q.all(`SELECT u.id user_id, u.name, a.category FROM applications a JOIN users u ON u.id = a.user_id WHERE a.event_id = ? AND a.status = 'confirmed'`, e25) as any[];
  const t25s = ['#19b37a', '#f0433a', '#2a9df4'];
  const plan25 = planTeams(parts25, { teamCount: 3, programmers: 2, designers: 1 }, 2025);
  const games25: number[] = [];
  const titles25 = [
    { title: 'Fener', genre: 'Hayatta kalma', engine: 'HTML5 Canvas', file: 'fener.html',
      desc: 'Fenerinin ışığı her saniye azalıyor. Karanlıkta parlayan kıvılcımları toplayarak ışığını tazele; ışığın kenarında bekleyen gölgelere yakalanma.',
      how: 'Ok tuşlarıyla hareket et. Boşluk ile parlama yap: biraz ışık harcar ama gölgeleri geri iter.' },
    { title: 'Gece Bekçisi', genre: 'Gizlilik', engine: 'HTML5 Canvas', file: 'gece-bekcisi.html',
      desc: 'Müzede mahsur kalan bir kara kedisin. Üç anahtarı topla ve kapıdan kaç; bekçinin el feneri seni görürse gece biter.',
      how: 'Ok tuşlarıyla hareket et, Shift basılıyken sessizce yürü. Kasalar el fenerinin ışığını keser, arkalarına saklan.' },
    { title: 'Silüet', genre: 'Ritim', engine: 'HTML5 Canvas + Web Audio', file: 'siluet.html',
      desc: 'Gün batımında bir gölge dansçı. Notaları zamanında yakaladıkça silüet yeni bir poz alır; sekiz nota kaçırırsan perde iner.',
      how: 'Notalar çizgiye geldiğinde ok tuşlarından ←, ↓ veya → tuşuna bas. Art arda isabet kombo çarpanını büyütür.' },
  ];
  plan25.forEach((t, i) => {
    const tid = q.run('INSERT INTO teams(event_id, name, color, motto) VALUES (?,?,?,?)', e25, t.name, t25s[i], 'Gölgeden korkma, gölge ol.').id;
    for (const m of t.members) q.run('INSERT INTO team_members(team_id, event_id, user_id, category) VALUES (?,?,?,?)', tid, e25, m.user_id, m.category);
    const gm = titles25[i];
    const gid = q.run(`INSERT INTO games(event_id, team_id, title, description, genre, engine, tech, instructions, published, repo_url) VALUES (?,?,?,?,?,?,?,?,1,?)`, e25, tid, gm.title,
      gm.desc, gm.genre, gm.engine, 'JavaScript, piksel sanat', gm.how, 'https://github.com/jamhane-demo/' + gm.file.replace('.html', '')).id;
    const vid = q.run('INSERT INTO game_versions(game_id, version, notes, html5_dir, created_by, created_at) VALUES (?,1,?,?,?,?)', gid, 'Jam teslimi', installGame(gm.file), t.members[0].user_id, at(-354.2 * D)).id;
    q.run('UPDATE games SET final_version_id = ? WHERE id = ?', vid, gid);
    games25.push(gid);
  });
  const jc25 = q.all(`SELECT id FROM criteria WHERE event_id = ? AND scope = 'jury'`, e25);
  games25.forEach((g, i) => {
    q.run(`INSERT INTO jury_reviews(game_id, jury_id, status, feedback, submitted_at) VALUES (?,?, 'submitted', ?, ?)`, g, j1, 'Temaya güçlü bir yorum; oynanış döngüsü kısa ama tatmin edici.', at(-353.5 * D));
    jc25.forEach((c, k) => q.run('INSERT INTO jury_scores(game_id, jury_id, criterion_id, score) VALUES (?,?,?,?)', g, j1, c.id, 9 - i - (k % 2) * 0.5));
  });
  ['Birincilik', 'İkincilik', 'Üçüncülük'].forEach((n, i) => q.run('INSERT INTO awards(event_id, name, game_id, rank) VALUES (?,?,?,?)', e25, n, games25[i], i + 1));
  const t25 = [['Oyun tasarımına giriş', 120], ['Godot ile 2D platform', 180], ['Piksel sanat temelleri', 120]] as const;
  t25.forEach(([title, mins], i) => {
    const tid = q.run('INSERT INTO trainings(event_id, title, description, location, starts_at, planned_minutes, actual_minutes, approved_by, approved_at) VALUES (?,?,?,?,?,?,?,?,?)',
      e25, title, '', 'B-204', at((-370 + i * 2) * D), mins, mins, orgA, at(-360 * D)).id;
    q.run(`INSERT INTO training_staff VALUES (?,?,'trainer')`, tid, tr1);
    for (const p of parts25) q.run(`INSERT INTO attendance(training_id, user_id, status, method) VALUES (?,?, 'present', 'qr')`, tid, p.user_id);
    q.run(`INSERT INTO payouts(training_id, user_id, role, minutes, hourly_kurus, amount_kurus, status, paid_at, payment_note) VALUES (?,?, 'trainer', ?, 120000, ?, 'paid', ?, 'Banka havalesi')`, tid, tr1, mins, mins * 2000, at(-340 * D));
  });
  for (const p of parts25) q.run(`INSERT INTO certificates(code, event_id, user_id, kind, title, issued_at) VALUES (?,?,?, 'participant', ?, ?)`, certCode(), e25, p.user_id, 'BAÜN Oyun Kampı 2025 Katılım Belgesi', at(-350 * D));
  q.run(`INSERT INTO certificates(code, event_id, user_id, kind, title, issued_at) VALUES ('JH-DEMO2025OK', ?, ?, 'trainer', 'BAÜN Oyun Kampı 2025 Eğitmen Belgesi', ?)`, e25, tr1, at(-350 * D));
  q.run(`INSERT INTO certificates(code, event_id, user_id, kind, title, issued_at, revoked_at, revoke_reason) VALUES ('JH-IPTAL00001', ?, ?, 'participant', 'BAÜN Oyun Kampı 2025 Katılım Belgesi', ?, ?, 'Devam koşulu sonradan karşılanmadı')`, e25, students[11].id, at(-350 * D), at(-345 * D));
  q.run(`INSERT INTO sponsors(event_id, name, url, tier, cash_kurus, in_kind) VALUES (?, 'Kuzey Yazılım', 'https://example.com', 'ana sponsor', 1500000, 'Ödül bilgisayarı')`, e25);
  q.run(`INSERT INTO budget_items(event_id, kind, category, amount_kurus, note) VALUES (?, 'expense', 'Yemek ve ikram', 850000, 'Jam boyunca 3 öğün')`, e25);

  /* ========== 2) Yarışma aşamasında: 2026 ========== */
  const e26 = ev({ slug: 'game-jam-2026', name: 'BAÜN Game Jam 2026', year: 2026, description: DESC, rules: RULES, location: 'Çağış Yerleşkesi, Kütüphane Etkinlik Salonu', contact: 'gamejam@balikesir.edu.tr',
    status: 'published', phase: 'jam', app_open: at(-40 * D), app_close: at(-25 * D), training_start: at(-14 * D), creative_deadline: at(-3 * D), jam_start: at(-20 * H), theme_reveal_at: at(-20 * H),
    jam_end: at(28 * H), results_at: at(3 * D), jam_theme: 'Bir şey eksik', quota_programmer: 8, quota_designer: 4, team_count: 4, team_programmers: 2, team_designers: 1, attendance_threshold: 70 },
    ['#6c3cf0', '#ffc21a', '#eef2f7', 'Bricolage Grotesque', 'map', 'dots'], '48 saat, rastgele takımlar, tek bir tema.');
  criteria(e26);
  for (const [u, r] of [[orgA, 'organizer'], [orgB, 'organizer'], [tr1, 'trainer'], [tr2, 'trainer'], [as1, 'assistant'], [j1, 'jury'], [j2, 'jury']] as const) role(u, e26, r);
  const s26 = students.slice(4, 22);
  s26.forEach((s, k) => {
    const cat = k < 11 ? 'programmer' : 'designer';
    const conf = (cat === 'programmer' && k < 8) || (cat === 'designer' && k >= 11 && k < 15);
    const prior = q.get<{ n: number }>(`SELECT COUNT(*) n FROM applications WHERE student_no = ? AND status = 'rejected'`, s.no)!.n;
    apply(e26, s, cat, conf ? 'confirmed' : k % 2 ? 'waitlisted' : 'rejected', { prior, created: at(-30 * D), accepted: conf ? at(-24 * D) : null, deadline: conf ? at(-21 * D) : null });
    if (conf) role(s.id, e26, 'participant');
  });
  const parts26 = q.all(`SELECT u.id user_id, u.name, a.category FROM applications a JOIN users u ON u.id = a.user_id WHERE a.event_id = ? AND a.status = 'confirmed' ORDER BY u.id`, e26) as any[];
  const trainings26 = [['Oyun tasarımı: çekirdek döngü', -14, 120, tr1], ['Unity ile 2D fizik', -12, 180, tr1], ['Godot ve GDScript', -10, 180, tr2], ['Piksel sanat ve animasyon', -8, 120, tr2], ['Ses tasarımı ve juiciness', -5, 90, tr1], ['Jam stratejisi ve kapsam yönetimi', 2, 60, tr2]] as const;
  q.run(`INSERT INTO rates(event_id, role, hourly_kurus) VALUES (?, 'trainer', 150000), (?, 'assistant', 75000)`, e26, e26);
  q.run(`INSERT INTO rates(event_id, role, user_id, hourly_kurus) VALUES (?, 'trainer', ?, 180000)`, e26, tr2);
  trainings26.forEach(([title, day, mins, who], i) => {
    const past = day < 0;
    const tid = q.run('INSERT INTO trainings(event_id, title, description, location, starts_at, planned_minutes, actual_minutes, approved_by, approved_at) VALUES (?,?,?,?,?,?,?,?,?)',
      e26, title, 'Uygulamalı oturum. Bilgisayarını ve şarj aletini getir.', i % 2 ? 'Laboratuvar 3' : 'B-204', at(day * D + 10 * H), mins, past && i < 3 ? mins - 10 * (i % 2) : null, past && i < 3 ? orgA : null, past && i < 3 ? at((day + 1) * D) : null).id;
    q.run('INSERT INTO training_staff VALUES (?,?,?)', tid, who, 'trainer');
    if (i % 2 === 0) q.run(`INSERT INTO training_staff VALUES (?,?, 'assistant')`, tid, as1);
    if (past) parts26.forEach((p, k) => {
      const st = (k + i) % 9 === 0 ? 'absent' : (k + i) % 7 === 0 ? 'late' : (k + i) % 11 === 0 ? 'excused' : 'present';
      if (st !== 'absent') q.run('INSERT INTO attendance(training_id, user_id, status, method) VALUES (?,?,?,?)', tid, p.user_id, st, st === 'excused' ? 'manual' : 'qr');
    });
    if (past && i < 3) {
      const staff = q.all('SELECT user_id, role FROM training_staff WHERE training_id = ?', tid);
      for (const s of staff) {
        const rate = s.role === 'assistant' ? 75000 : s.user_id === tr2 ? 180000 : 150000;
        const m = mins - 10 * (i % 2);
        q.run(`INSERT INTO payouts(training_id, user_id, role, minutes, hourly_kurus, amount_kurus, status, paid_at, payment_note) VALUES (?,?,?,?,?,?,?,?,?)`, tid, s.user_id, s.role, m, rate, Math.round(m * rate / 60), i === 0 ? 'paid' : 'approved', i === 0 ? at(-5 * D) : null, i === 0 ? 'Döner sermaye ödemesi' : null);
      }
    }
    if (i === 1) {
      q.run(`INSERT INTO materials(training_id, user_id, kind, title, url) VALUES (?,?, 'slides', 'Sunum: Unity 2D fizik', 'https://docs.unity3d.com/Manual/Physics2DReference.html'), (?,?, 'code', 'Örnek proje deposu', 'https://github.com/jamhane-demo/unity-2d')`, tid, tr1, tid, tr1);
      q.run('INSERT INTO questions(training_id, user_id, body, answer, answered_by) VALUES (?,?,?,?,?)', tid, parts26[0].user_id, 'Rigidbody2D ile karakter kontrolcüsü arasındaki farkı tekrar anlatabilir misiniz?', 'Kinematic gövde fizik motorundan etkilenmez; hareketi sen verirsin. Dinamik gövdede kuvvet uygularsın.', tr1);
    }
  });
  // Yaratıcı girdiler
  const concepts = ['zaman', 'yankı', 'anahtar', 'deniz', 'unutmak', 'kule', 'ayna', 'tohum', 'pusula', 'gölge', 'saat', 'harita'];
  const colors = ['#ff5a5f', '#2ec4b6', '#ffbf69', '#6c3cf0', '#00a6fb', '#9ef01a', '#f72585', '#3a0ca3'];
  parts26.forEach((p, k) => {
    q.run('INSERT INTO creative_inputs(event_id, user_id, kind, idx, value) VALUES (?,?,?,?,?)', e26, p.user_id, 'concept', 0, concepts[k % 12]);
    q.run('INSERT INTO creative_inputs(event_id, user_id, kind, idx, value) VALUES (?,?,?,?,?)', e26, p.user_id, 'concept', 1, concepts[(k + 5) % 12]);
    q.run('INSERT INTO creative_inputs(event_id, user_id, kind, idx, value) VALUES (?,?,?,?,?)', e26, p.user_id, 'color', 0, colors[k % 8]);
    q.run('INSERT INTO creative_inputs(event_id, user_id, kind, idx, value) VALUES (?,?,?,?,?)', e26, p.user_id, 'color', 1, colors[(k + 3) % 8]);
    q.run('INSERT INTO creative_inputs(event_id, user_id, kind, idx, value) VALUES (?,?,?,?,?)', e26, p.user_id, 'sentence', 0, 'Kapı hep yanlış zamanda açılıyordu.');
  });
  // Takımlar
  const plan26 = planTeams(parts26, { teamCount: 4, programmers: 2, designers: 1 }, 42);
  const gen = q.run('INSERT INTO team_generations(event_id, by_user, seed, plan, applied, created_at) VALUES (?,?,?,?,1,?)', e26, orgA, 42, JSON.stringify(plan26), at(-2 * D)).id;
  const tcol = ['#6c3cf0', '#19b37a', '#f0433a', '#2a9df4'];
  plan26.forEach((t, i) => {
    const tid = q.run('INSERT INTO teams(event_id, name, color, motto, generation_id, repo_url) VALUES (?,?,?,?,?,?)', e26, t.name, tcol[i], ['Eksik parça biziz.', 'Önce çalışsın, sonra güzelleşsin.', 'Bug değil özellik.', 'Bir kare daha.'][i], gen, i < 2 ? 'https://github.com/jamhane-demo/jam-2026' : null).id;
    t.members.forEach((m, k) => q.run('INSERT INTO team_members(team_id, event_id, user_id, category, task) VALUES (?,?,?,?,?)', tid, e26, m.user_id, m.category, m.category === 'designer' ? 'Sanat ve UI' : k === 0 ? 'Oynanış' : 'Sistemler'));
    for (const [title, st] of [['Çekirdek mekanik prototipi', 'done'], ['Karakter sprite seti', i % 2 ? 'done' : 'doing'], ['Bölüm tasarımı', 'doing'], ['Ses efektleri', 'todo'], ['Ana menü', 'todo']] as const)
      q.run('INSERT INTO team_tasks(team_id, title, assignee, status) VALUES (?,?,?,?)', tid, title, t.members[0].user_id, st);
    q.run('INSERT INTO devlogs(team_id, user_id, body, created_at) VALUES (?,?,?,?)', tid, t.members[0].user_id, 'Temayı "eksik olan şey oyuncunun kendisi" diye yorumladık. İlk prototip çalışıyor!', at(-12 * H));
    if (i < 2) {
      const gid = q.run('INSERT INTO games(event_id, team_id, title, description, genre, engine, tech, instructions) VALUES (?,?,?,?,?,?,?,?)', e26, tid, i === 0 ? 'Kayıp Kare' : 'Yarım Harita',
        'Her bölümde bir şey eksik: bazen zemin, bazen ışık, bazen sen. Eksik parçayı bulup yerine koyarak ilerle.', i === 0 ? 'Bulmaca' : 'Keşif', i === 0 ? 'HTML5 Canvas' : 'Godot', 'JavaScript, Aseprite',
        'Ok tuşları ya da WASD ile hareket et, süre bitmeden eksik kareleri topla. Tüm kareleri toplayınca bölüm biter; kalan süre bonus puan olur.').id;
      if (i === 0) {
        const dir = installGame('kayip-kare.html');
        const vid = q.run('INSERT INTO game_versions(game_id, version, notes, html5_dir, created_by, created_at) VALUES (?,1,?,?,?,?)', gid, 'İlk oynanabilir sürüm', dir, t.members[0].user_id, at(-6 * H)).id;
        q.run('UPDATE games SET final_version_id = ? WHERE id = ?', vid, gid);
      } else q.run('INSERT INTO game_versions(game_id, version, notes, created_by, created_at) VALUES (?,1,?,?,?)', gid, 'Prototip', t.members[0].user_id, at(-3 * H));
    }
  });
  q.run(`INSERT INTO support_tickets(event_id, team_id, user_id, body, created_at) SELECT ?, t.id, tm.user_id, 'Tilemap çarpışmaları köşelerde takılıyor, yardım lazım.', ? FROM teams t JOIN team_members tm ON tm.team_id = t.id WHERE t.event_id = ? LIMIT 1`, e26, at(-2 * H), e26);
  q.run(`INSERT INTO announcements(event_id, audience, title, body, created_by, publish_at) VALUES (?, 'all', 'Tema açıklandı!', 'Yarışma teması etkinlik sayfasında. Kolay gelsin, uyumayı unutmayın.', ?, ?), (?, 'participant', 'Teslim hatırlatması', 'Final sürümünüzü teslim süresinden önce işaretlemeyi unutmayın.', ?, ?)`, e26, orgA, at(-20 * H), e26, orgA, at(-1 * H));
  q.run(`INSERT INTO sponsors(event_id, name, url, tier, cash_kurus, in_kind) VALUES (?, 'Kuzey Yazılım', 'https://example.com', 'ana sponsor', 2500000, ''), (?, 'Ege Kahve', 'https://example.com', 'destekçi', 0, '200 kahve'), (?, 'Balıkesir Teknokent', 'https://example.com', 'altın', 1000000, '20 bilgisayar')`, e26, e26, e26);
  q.run(`INSERT INTO budget_items(event_id, kind, category, amount_kurus, note) VALUES (?, 'expense', 'Yemek ve ikram', 1200000, 'Jam boyunca 4 öğün'), (?, 'expense', 'Ödül', 900000, 'İlk üç takım'), (?, 'expense', 'Baskı', 150000, 'Afiş ve yaka kartı'), (?, 'income', 'Fakülte desteği', 500000, '')`, e26, e26, e26, e26);
  q.run(`INSERT INTO org_tasks(event_id, title, assignee, status) VALUES (?, 'Jam salonu rezervasyonu', ?, 'done'), (?, 'Gece ikramı siparişi', ?, 'doing'), (?, 'Jüri sunum düzeni', ?, 'todo')`, e26, orgA, e26, orgB, e26, orgB);

  /* ========== 1) Başvurusu açık: 2027 ========== */
  const e27 = ev({ slug: 'kis-jam-2027', name: 'BAÜN Kış Jam 2027', year: 2027, description: DESC, rules: RULES, location: 'Çağış Yerleşkesi', contact: 'gamejam@balikesir.edu.tr',
    status: 'published', phase: 'application', app_open: at(-5 * D), app_close: at(12 * D), training_start: at(20 * D), jam_start: at(40 * D), theme_reveal_at: at(40 * D), jam_end: at(42 * D), results_at: at(44 * D),
    jam_theme: 'Gizli tema: erken okunamaz', quota_programmer: 16, quota_designer: 8, team_count: 8, team_programmers: 2, team_designers: 1, copied_from: e26 },
    ['#2a9df4', '#ff7ab6', '#eaf4fc', 'Sora', 'map', 'waves'], 'Soğuk hava, sıcak kod. Başvurular açık.');
  criteria(e27);
  role(orgA, e27, 'organizer'); role(orgB, e27, 'organizer'); role(tr1, e27, 'trainer'); role(j1, e27, 'jury');
  students.slice(10, 30).forEach((s, k) => {
    const prior = q.get<{ n: number }>(`SELECT COUNT(*) n FROM applications WHERE student_no = ? AND status IN ('rejected','waitlisted')`, s.no)!.n;
    const aid = apply(e27, s, k % 3 === 2 ? 'designer' : 'programmer', 'submitted', { prior, created: at(-(k % 5) * D) });
    if (k === 19) q.run('UPDATE applications SET email_verified = 0 WHERE id = ?', aid);
  });
  // Organizatör A birkaç adayı puanlamış
  const ac = q.all(`SELECT id FROM criteria WHERE event_id = ? AND scope = 'application'`, e27);
  q.all('SELECT id FROM applications WHERE event_id = ? LIMIT 10', e27).forEach((a, k) => ac.forEach((c, j) => q.run('INSERT INTO application_scores VALUES (?,?,?,?)', a.id, orgA, c.id, 4 + ((k * 3 + j) % 6))));

  /* Taslak */
  ev({ slug: 'bahar-kampi-2027', name: 'Bahar Kampı 2027 (taslak)', year: 2027, status: 'draft', phase: 'application', description: 'Hazırlık aşamasında.' }, ['#f0433a', '#1b1f3b', '#fbefee', 'Fraunces', 'poster', 'none'], 'Yakında.');
  role(orgA, q.get('SELECT id FROM events WHERE slug = ?', 'bahar-kampi-2027')!.id, 'organizer');
  void admin;
});

console.log(process.env.DEMO_PAROLA ? 'Demo verisi yüklendi. Demo hesaplarının parolası: DEMO_PAROLA değeri.' : `Demo verisi yüklendi. Demo hesaplarının parolası: ${demoParola}`);
db.close();
