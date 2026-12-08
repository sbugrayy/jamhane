import { q, tx, type Row } from '../db/index.js';
import { badRequest, conflict, forbidden, notFound } from '../lib/errors.js';
import { audit, randomToken } from '../lib/security.js';

/** Yarışma teması: açıklanma zamanından önce sunucu tarafında asla döndürülmez. */
export function revealedTheme(ev: Row): string | null {
  if (!ev.theme_reveal_at || !ev.jam_theme) return null;
  return new Date(ev.theme_reveal_at) <= new Date() ? ev.jam_theme : null;
}

export const isJamOpen = (ev: Row) => !!ev.jam_start && !!ev.jam_end && new Date(ev.jam_start) <= new Date() && new Date() <= new Date(ev.jam_end);
export const isAfterDeadline = (ev: Row) => !!ev.jam_end && new Date() > new Date(ev.jam_end);

/** Son tarih sonrası değişiklik engeli (organizatör onayı/yayın hariç). */
export function assertSubmissionOpen(ev: Row) {
  if (!ev.jam_start || new Date() < new Date(ev.jam_start)) throw forbidden('Yarışma henüz başlamadı.');
  if (isAfterDeadline(ev)) throw forbidden('Teslim süresi doldu; değişiklik yapılamaz.');
}

export function addVersion(gameId: number, userId: number, notes: string, html5Dir: string | null) {
  return tx(() => {
    const g = q.get('SELECT g.*, e.jam_start, e.jam_end FROM games g JOIN events e ON e.id = g.event_id WHERE g.id = ?', gameId);
    if (!g) throw notFound();
    assertSubmissionOpen(g);
    const next = (q.get<{ v: number }>('SELECT COALESCE(MAX(version),0) v FROM game_versions WHERE game_id = ?', gameId)!.v) + 1;
    const id = q.run('INSERT INTO game_versions(game_id, version, notes, html5_dir, created_by) VALUES (?,?,?,?,?)', gameId, next, notes, html5Dir, userId).id;
    audit(userId, 'game.version', 'game', gameId, { version: next });
    return { id, version: next };
  });
}

/** Jüriye sunulacak sürüm kesinleştirilir; son tarih sonrası değiştirilemez. */
export function finalizeVersion(gameId: number, versionId: number, userId: number) {
  tx(() => {
    const g = q.get('SELECT g.id, e.jam_start, e.jam_end FROM games g JOIN events e ON e.id = g.event_id WHERE g.id = ?', gameId)!;
    assertSubmissionOpen(g);
    const v = q.get('SELECT id FROM game_versions WHERE id = ? AND game_id = ?', versionId, gameId);
    if (!v) throw badRequest('Sürüm bu oyuna ait değil.');
    q.run('UPDATE games SET final_version_id = ? WHERE id = ?', versionId, gameId);
    audit(userId, 'game.finalize', 'game', gameId, { versionId });
  });
}

/* ---------- Jüri ---------- */

/** Kriter ağırlıkları toplamı 100 olmalı; aksi halde reddedilir. */
export function validateWeights(weights: number[]) {
  if (!weights.length) throw badRequest('En az bir kriter gerekli.');
  if (weights.some((w) => !(w > 0))) throw badRequest('Ağırlıklar pozitif olmalı.');
  const sum = weights.reduce((a, b) => a + b, 0);
  if (Math.abs(sum - 100) > 0.001) throw badRequest(`Kriter ağırlıklarının toplamı 100 olmalı (şu an ${sum}).`);
}

export function saveReview(gameId: number, juryId: number, scores: Record<number, number>, feedback: string, submit: boolean) {
  tx(() => {
    const g = q.get('SELECT event_id, final_version_id FROM games WHERE id = ?', gameId);
    if (!g) throw notFound();
    const isJury = q.get(`SELECT 1 FROM event_roles WHERE user_id = ? AND event_id = ? AND role = 'jury'`, juryId, g.event_id);
    if (!isJury) throw forbidden('Bu etkinliğin jürisi değilsiniz.');
    const cur = q.get('SELECT status FROM jury_reviews WHERE game_id = ? AND jury_id = ?', gameId, juryId);
    if (cur?.status === 'submitted') throw conflict('Onaylanmış değerlendirme değiştirilemez.');
    const crit = q.all('SELECT id, max_score FROM criteria WHERE event_id = ? AND scope = ?', g.event_id, 'jury');
    for (const c of crit) {
      const s = scores[c.id];
      if (s === undefined || Number.isNaN(s)) { if (submit) throw badRequest('Onaylamak için tüm kriterleri puanlayın.'); continue; }
      if (s < 0 || s > c.max_score) throw badRequest(`Puan 0–${c.max_score} arasında olmalı.`);
      q.run(`INSERT INTO jury_scores(game_id, jury_id, criterion_id, score) VALUES (?,?,?,?)
        ON CONFLICT(game_id, jury_id, criterion_id) DO UPDATE SET score = excluded.score`, gameId, juryId, c.id, s);
    }
    q.run(`INSERT INTO jury_reviews(game_id, jury_id, status, feedback, submitted_at) VALUES (?,?,?,?,?)
      ON CONFLICT(game_id, jury_id) DO UPDATE SET status = excluded.status, feedback = excluded.feedback, submitted_at = excluded.submitted_at`,
      gameId, juryId, submit ? 'submitted' : 'draft', feedback, submit ? new Date().toISOString() : null);
    if (submit) audit(juryId, 'jury.submit', 'game', gameId);
  });
}

export interface Result { game_id: number; title: string; team: string; score: number; reviews: number; votes: number; rank: number }
/**
 * Nihai puan: yalnızca ONAYLANMIŞ değerlendirmeler; her jürinin ağırlıklı puanı 0–100'e normalize edilip ortalanır.
 * Eşitlik kuralı: (1) en yüksek ağırlıklı kriterdeki ortalama, (2) halk oyu, (3) erken final sürümü.
 */
export function results(eventId: number): Result[] {
  const crit = q.all('SELECT id, weight, max_score FROM criteria WHERE event_id = ? AND scope = ? ORDER BY weight DESC, id', eventId, 'jury');
  const games = q.all(`SELECT g.id, g.title, t.name team, g.final_version_id,
      (SELECT COUNT(*) FROM votes v WHERE v.game_id = g.id) votes FROM games g JOIN teams t ON t.id = g.team_id WHERE g.event_id = ?`, eventId);
  const sc = q.all(`SELECT s.* FROM jury_scores s JOIN jury_reviews r ON r.game_id = s.game_id AND r.jury_id = s.jury_id AND r.status = 'submitted'
    JOIN games g ON g.id = s.game_id WHERE g.event_id = ?`, eventId);
  const rows = games.map((g) => {
    const mine = sc.filter((s) => s.game_id === g.id);
    const juries = [...new Set(mine.map((s) => s.jury_id))];
    const per = juries.map((j) => crit.reduce((a, c) => {
      const s = mine.find((x) => x.jury_id === j && x.criterion_id === c.id);
      return a + (s ? (s.score / c.max_score) * c.weight : 0);
    }, 0));
    const top = crit[0] ? mine.filter((s) => s.criterion_id === crit[0].id) : [];
    return {
      game_id: g.id, title: g.title, team: g.team, votes: g.votes, reviews: juries.length,
      score: per.length ? Math.round((per.reduce((a, b) => a + b, 0) / per.length) * 100) / 100 : 0,
      tie1: top.length ? top.reduce((a, b) => a + b.score, 0) / top.length : 0, tie3: g.final_version_id ?? 1e9, rank: 0,
    };
  });
  rows.sort((a, b) => b.score - a.score || b.tie1 - a.tie1 || b.votes - a.votes || a.tie3 - b.tie3);
  rows.forEach((r, i) => (r.rank = i + 1));
  return rows.map(({ tie1, tie3, ...r }) => r);
}

/** Sonuçlar planlanan zamandan önce yalnızca organizatöre görünür. */
export const resultsPublic = (ev: Row) => !!ev.results_at && new Date(ev.results_at) <= new Date();

/** Halkın favorisi: giriş yapmış kişi başı etkinlikte tek oy (DB UNIQUE), kendi takımına oy yok. */
export function castVote(eventId: number, gameId: number, userId: number) {
  return tx(() => {
    const g = q.get('SELECT id, team_id, published FROM games WHERE id = ? AND event_id = ?', gameId, eventId);
    if (!g || !g.published) throw notFound('Oyun bulunamadı.');
    const own = q.get('SELECT 1 FROM team_members WHERE team_id = ? AND user_id = ?', g.team_id, userId);
    if (own) throw forbidden('Kendi takımının oyununa oy veremezsin.');
    try { q.run('INSERT INTO votes(event_id, game_id, user_id) VALUES (?,?,?)', eventId, gameId, userId); }
    catch (e) { if (String(e).includes('UNIQUE')) throw conflict('Bu etkinlikte oy hakkını zaten kullandın.'); throw e; }
  });
}

/* ---------- Sertifika ---------- */
export function certCode() {
  return 'JH-' + randomToken(9).replace(/[-_]/g, 'X').toUpperCase().slice(0, 10);
}

/** Devam koşuluna göre otomatik belge tanımlama. */
export function autoIssueCertificates(eventId: number, byUser: number, rateFn: (e: number, u: number) => { rate: number }) {
  const ev = q.get('SELECT * FROM events WHERE id = ?', eventId)!;
  let issued = 0, skipped = 0;
  tx(() => {
    const people = q.all('SELECT user_id, role FROM event_roles WHERE event_id = ?', eventId);
    for (const p of people) {
      if (p.role === 'organizer') continue;
      if (p.role === 'participant' && rateFn(eventId, p.user_id).rate < ev.attendance_threshold) { skipped++; continue; }
      const title = `${ev.name} ${({ participant: 'Katılım', trainer: 'Eğitmen', assistant: 'Yardımcı Eğitmen', jury: 'Jüri' } as Record<string, string>)[p.role]} Belgesi`;
      const r = q.run('INSERT OR IGNORE INTO certificates(code, event_id, user_id, kind, title) VALUES (?,?,?,?,?)', certCode(), eventId, p.user_id, p.role, title);
      issued += r.changes;
    }
    for (const a of q.all(`SELECT a.name, g.team_id FROM awards a JOIN games g ON g.id = a.game_id WHERE a.event_id = ?`, eventId)) {
      for (const m of q.all('SELECT user_id FROM team_members WHERE team_id = ?', a.team_id)) {
        issued += q.run('INSERT OR IGNORE INTO certificates(code, event_id, user_id, kind, title) VALUES (?,?,?,?,?)', certCode(), eventId, m.user_id, 'award', `${ev.name} ${a.name} Ödülü`).changes;
      }
    }
    audit(byUser, 'cert.auto_issue', 'event', eventId, { issued, skipped });
  });
  return { issued, skipped };
}
