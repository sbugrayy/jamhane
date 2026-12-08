import { q, tx } from '../db/index.js';
import { badRequest, notFound } from '../lib/errors.js';

/**
 * Arcade kabini skor tablosu. Skoru oyun (ayrı origin'deki iframe) bildirir; sunucu bunu doğrulayamaz.
 * Bu yüzden tablo yalnızca eğlence amaçlıdır ve jüri puanı ile halk oylamasından tamamen ayrıdır.
 */
export const MAX_SCORE = 1_000_000_000;
const MIN_INTERVAL_MS = 2000; // aynı kişinin aynı oyuna art arda gönderimlerini yavaşlatır

export interface ScoreRow { name: string; score: number; me: boolean }

export function submitScore(gameId: number, userId: number, raw: unknown, now = Date.now()): { best: number; improved: boolean } {
  const score = typeof raw === 'number' ? raw : typeof raw === 'string' && raw.trim() !== '' ? Number(raw) : NaN;
  if (!Number.isInteger(score) || score < 0 || score > MAX_SCORE) throw badRequest('Geçersiz skor.');
  return tx(() => {
    const g = q.get('SELECT id FROM games WHERE id = ? AND published = 1', gameId);
    if (!g) throw notFound('Oyun bulunamadı.');
    const cur = q.get<{ score: number; updated_at: string }>('SELECT score, updated_at FROM game_scores WHERE game_id = ? AND user_id = ?', gameId, userId);
    if (!cur) {
      q.run('INSERT INTO game_scores(game_id, user_id, score, updated_at) VALUES (?,?,?,?)', gameId, userId, score, new Date(now).toISOString());
      return { best: score, improved: true };
    }
    if (now - Date.parse(cur.updated_at) < MIN_INTERVAL_MS || score <= cur.score) return { best: cur.score, improved: false };
    q.run('UPDATE game_scores SET score = ?, updated_at = ? WHERE game_id = ? AND user_id = ?', score, new Date(now).toISOString(), gameId, userId);
    return { best: score, improved: true };
  });
}

/** Herkese açık tabloda yalnızca ad ve soyadın baş harfi gösterilir (ör. "Doruk K."). */
export function shortName(full: string): string {
  const parts = String(full).trim().split(/\s+/).filter(Boolean);
  if (parts.length < 2) return parts[0] ?? 'Oyuncu';
  return `${parts.slice(0, -1).join(' ')} ${parts[parts.length - 1][0].toLocaleUpperCase('tr-TR')}.`;
}

export function topScores(gameId: number, userId?: number | null, limit = 10): ScoreRow[] {
  return q.all(`SELECT s.user_id, u.name, s.score FROM game_scores s JOIN users u ON u.id = s.user_id
    WHERE s.game_id = ? AND u.is_active = 1 ORDER BY s.score DESC, s.updated_at ASC LIMIT ?`, gameId, limit)
    .map((r) => ({ name: shortName(r.name), score: r.score, me: r.user_id === userId }));
}
