import { q, tx, type Row } from '../db/index.js';
import { config } from '../config.js';
import { conflict, badRequest, notFound } from '../lib/errors.js';
import { enqueueMail, notify, TEMPLATES } from '../lib/mail.js';
import { audit, randomToken, sha256 } from '../lib/security.js';
import { fmtDate } from '../lib/html.js';

export interface Ranked extends Row { base: number; bonus: number; total: number; raters: number }

/**
 * Puan sıralaması: her organizatörün kriter puanları ağırlıklı ortalamayla 0–100'e normalize edilir,
 * organizatörler arası ortalama alınır; öncelikli sınıf ve önceki ret bonusları eklenir.
 */
export function ranking(eventId: number, category?: string): Ranked[] {
  const ev = q.get('SELECT priority_years, priority_bonus, prior_reject_bonus FROM events WHERE id = ?', eventId);
  if (!ev) throw notFound();
  const years: number[] = JSON.parse(ev.priority_years);
  const crit = q.all('SELECT id, weight, max_score FROM criteria WHERE event_id = ? AND scope = ?', eventId, 'application');
  const wsum = crit.reduce((a, c) => a + c.weight, 0) || 1;
  const apps = q.all(`SELECT a.*, f.name faculty, d.name department FROM applications a
    JOIN faculties f ON f.id = a.faculty_id JOIN departments d ON d.id = a.department_id
    WHERE a.event_id = ? ${category ? 'AND a.category = ?' : ''}`, ...(category ? [eventId, category] : [eventId]));
  const scores = q.all(`SELECT s.application_id, s.organizer_id, s.criterion_id, s.score FROM application_scores s
    JOIN applications a ON a.id = s.application_id WHERE a.event_id = ?`, eventId);
  const out: Ranked[] = apps.map((a) => {
    const mine = scores.filter((s) => s.application_id === a.id);
    const raters = [...new Set(mine.map((s) => s.organizer_id))];
    const perRater = raters.map((r) => crit.reduce((acc, c) => {
      const s = mine.find((x) => x.organizer_id === r && x.criterion_id === c.id);
      return acc + (s ? (s.score / c.max_score) * (c.weight / wsum) * 100 : 0);
    }, 0));
    const base = perRater.length ? perRater.reduce((x, y) => x + y, 0) / perRater.length : 0;
    const bonus = (years.includes(a.grade_year) ? ev.priority_bonus : 0) + (a.prior_rejections > 0 ? ev.prior_reject_bonus : 0);
    return { ...a, base: round(base), bonus, total: round(base + bonus), raters: raters.length };
  });
  // Eşitlikte: öncelikli sınıf > önceki ret > erken başvuru
  return out.sort((x, y) => y.total - x.total || (y.bonus - x.bonus) || x.id - y.id);
}
const round = (n: number) => Math.round(n * 100) / 100;

/** Önceki yıllarda reddedilmiş başvuruların sayısı (öğrenci numarası kalıcı kimlik olarak kullanılır). */
export function priorRejections(studentNo: string, eventId: number) {
  return q.get<{ n: number }>(`SELECT COUNT(*) n FROM applications a JOIN events e ON e.id = a.event_id
    WHERE a.student_no = ? AND a.event_id != ? AND a.status IN ('rejected','waitlisted','expired')`, studentNo, eventId)?.n ?? 0;
}

function quotaFor(ev: Row, category: string) {
  return category === 'programmer' ? ev.quota_programmer : ev.quota_designer;
}
function takenSeats(eventId: number, category: string) {
  return q.get<{ n: number }>(`SELECT COUNT(*) n FROM applications WHERE event_id = ? AND category = ? AND status IN ('accepted','confirmed')`, eventId, category)!.n;
}

/**
 * Kabul: kontenjan kontrolü ve durum değişikliği tek bir IMMEDIATE transaction'da yapılır.
 * Aynı anda gelen iki kabul isteği sıralanır; son koltuğu yalnızca biri alabilir.
 * Hesap + aktivasyon belirteci + e-posta kuyruğu aynı transaction'da: e-posta hatası kabulü geri almaz.
 */
export function acceptApplication(appId: number, byUser: number, reason?: string) {
  return tx(() => {
    const a = q.get('SELECT * FROM applications WHERE id = ?', appId);
    if (!a) throw notFound();
    if (!['submitted', 'waitlisted'].includes(a.status)) throw conflict('Bu başvuru zaten sonuçlandırılmış.');
    if (!a.email_verified) throw badRequest('Adayın üniversite e-postası doğrulanmamış.');
    const ev = q.get('SELECT * FROM events WHERE id = ?', a.event_id)!;
    if (takenSeats(a.event_id, a.category) >= quotaFor(ev, a.category)) throw conflict('Bu kategorinin kontenjanı dolu.');
    // Hesap oluştur veya mevcut hesabı kullan
    let user = q.get('SELECT id FROM users WHERE email = ?', a.email);
    if (!user) user = { id: q.run('INSERT INTO users(email, name, password_hash, must_change_pw) VALUES (?,?,NULL,1)', a.email, a.full_name).id };
    const token = randomToken();
    q.run(`INSERT INTO auth_tokens(user_id, purpose, token_hash, expires_at) VALUES (?, 'activate', ?, datetime('now','+72 hours'))`, user.id, sha256(token));
    const deadline = new Date(Date.now() + ev.confirm_hours * 3600_000).toISOString();
    q.run(`UPDATE applications SET status='accepted', user_id=?, accepted_at=datetime('now'), confirm_deadline=?, manual_reason=COALESCE(?, manual_reason), updated_at=datetime('now') WHERE id=?`,
      user.id, deadline, reason ?? null, appId);
    const [subj, body] = TEMPLATES.accepted(a.full_name, ev.name, a.email, `${config.baseUrl}/aktivasyon/${token}`, fmtDate(deadline));
    enqueueMail(a.email, subj, body);
    notify(user.id, 'Kabul edildin!', `${ev.name} için katılımını onaylaman bekleniyor.`, '/panel');
    audit(byUser, 'application.accept', 'application', appId, { reason });
    return user.id;
  });
}

export function setStatus(appId: number, byUser: number, status: 'rejected' | 'waitlisted', reason?: string) {
  tx(() => {
    const a = q.get('SELECT status FROM applications WHERE id = ?', appId);
    if (!a) throw notFound();
    if (['confirmed', 'accepted'].includes(a.status)) throw conflict('Kabul edilmiş başvurunun durumu buradan değiştirilemez.');
    q.run(`UPDATE applications SET status=?, manual_reason=COALESCE(?, manual_reason), updated_at=datetime('now') WHERE id=?`, status, reason ?? null, appId);
    audit(byUser, `application.${status}`, 'application', appId, { reason });
  });
}

/** Katılım onayı / reddi (yalnızca başvuru sahibi). */
export function respond(appId: number, userId: number, accept: boolean) {
  return tx(() => {
    const a = q.get('SELECT * FROM applications WHERE id = ? AND user_id = ?', appId, userId);
    if (!a) throw notFound();
    if (a.status !== 'accepted') throw conflict('Bu davet artık yanıtlanamaz.');
    if (new Date(a.confirm_deadline) < new Date()) throw conflict('Onay süresi doldu.');
    if (accept) {
      q.run(`UPDATE applications SET status='confirmed', updated_at=datetime('now') WHERE id=?`, appId);
      q.run(`INSERT OR IGNORE INTO event_roles(user_id, event_id, role) VALUES (?,?, 'participant')`, userId, a.event_id);
    } else {
      q.run(`UPDATE applications SET status='declined', updated_at=datetime('now') WHERE id=?`, appId);
    }
    audit(userId, accept ? 'invite.confirm' : 'invite.decline', 'application', appId);
    if (!accept) promoteWaitlist(a.event_id, a.category, userId);
  });
}

/** Süresi dolan davetleri kapatır, boşalan koltuklara yedek listeden sıradakini davet eder. */
export function expireInvitations(eventId?: number) {
  const rows = q.all(`SELECT id, event_id, category FROM applications WHERE status='accepted' AND confirm_deadline < ? ${eventId ? 'AND event_id = ?' : ''}`,
    ...(eventId ? [new Date().toISOString(), eventId] : [new Date().toISOString()]));
  for (const r of rows) {
    tx(() => {
      q.run(`UPDATE applications SET status='expired', updated_at=datetime('now') WHERE id=? AND status='accepted'`, r.id);
      audit(null, 'invite.expire', 'application', r.id);
      promoteWaitlist(r.event_id, r.category, null);
    });
  }
  return rows.length;
}

function promoteWaitlist(eventId: number, category: string, byUser: number | null) {
  const next = ranking(eventId, category).find((a) => a.status === 'waitlisted' && a.email_verified);
  if (!next) return null;
  try {
    acceptApplication(next.id, byUser ?? adminId(), 'Yedek listeden otomatik davet');
    const ev = q.get('SELECT name FROM events WHERE id=?', eventId)!;
    const [s, b] = TEMPLATES.waitlistInvite(next.full_name, ev.name);
    enqueueMail(next.email, s, b);
    return next.id;
  } catch { return null; }
}
const adminId = () => q.get<{ id: number }>('SELECT id FROM users WHERE is_admin = 1 ORDER BY id LIMIT 1')?.id ?? 1;

/** GitHub profil özeti: kesinti/zaman aşımında sistem çalışmaya devam eder (önbellekli, zarif bozulma). */
export async function fetchGithub(appId: number): Promise<{ ok: boolean; msg: string }> {
  const a = q.get('SELECT github FROM applications WHERE id = ?', appId);
  const m = /github\.com\/([A-Za-z0-9-]{1,39})\/?$/.exec(a?.github ?? '');
  if (!m) return { ok: false, msg: 'Geçerli bir GitHub profil bağlantısı yok.' };
  try {
    const ctl = AbortSignal.timeout(4000);
    const headers: Record<string, string> = { 'User-Agent': 'jamhane-app', Accept: 'application/vnd.github+json' };
    if (config.githubToken) headers.Authorization = `Bearer ${config.githubToken}`;
    const r = await fetch(`https://api.github.com/users/${m[1]}/repos?per_page=100&sort=updated`, { signal: ctl, headers });
    if (!r.ok) throw new Error('GitHub API ' + r.status);
    const repos = (await r.json()) as Array<{ language: string | null; stargazers_count: number; fork: boolean; pushed_at: string }>;
    const own = repos.filter((x) => !x.fork);
    const langs: Record<string, number> = {};
    for (const x of own) if (x.language) langs[x.language] = (langs[x.language] ?? 0) + 1;
    const stats = { repos: own.length, stars: own.reduce((s, x) => s + x.stargazers_count, 0), langs, lastPush: own[0]?.pushed_at ?? null, fetchedAt: new Date().toISOString() };
    q.run('UPDATE applications SET github_stats = ? WHERE id = ?', JSON.stringify(stats), appId);
    return { ok: true, msg: 'GitHub verisi güncellendi.' };
  } catch (e) {
    return { ok: false, msg: 'GitHub şu an yanıt vermiyor; önbellekteki veri gösteriliyor. (' + (e as Error).message + ')' };
  }
}
