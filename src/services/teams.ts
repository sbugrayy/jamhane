import { q, tx } from '../db/index.js';
import { badRequest, conflict } from '../lib/errors.js';
import { audit } from '../lib/security.js';
import { notify } from '../lib/mail.js';

export interface Member { user_id: number; name: string; category: 'programmer' | 'designer' }
export interface TeamRule { teamCount: number; programmers: number; designers: number }
export interface PlannedTeam { name: string; members: Member[] }

/** Tekrarlanabilir rastgelelik (mulberry32): aynı seed aynı takımları üretir → ön izleme = uygulanan sonuç. */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function shuffle<T>(arr: T[], r: () => number): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

const NAMES = ['Piksel Korsanları', 'Sonsuz Döngü', 'Kayıp Sprite', 'Çift Zıplama', 'Hitbox', 'Son Kaydetme Noktası', 'Kod Kervanı', 'Kare Hızı', 'Boss Odası', 'Yan Görev', 'Ekmek Arası Shader', 'Lag Yok'];

/**
 * Kurallara uygun, dengeli ve rastgele takım planı. Yetersiz katılımcıda tutarsız takım ÜRETMEZ, hata verir.
 * Katılımcı fazlası varsa fazlalar takımlara sırayla dağıtılır (her takım kuralı en az karşılar).
 */
export function planTeams(members: Member[], rule: TeamRule, seed: number): PlannedTeam[] {
  if (rule.teamCount < 1) throw badRequest('Takım sayısı en az 1 olmalı.');
  const progs = members.filter((m) => m.category === 'programmer');
  const des = members.filter((m) => m.category === 'designer');
  const needP = rule.teamCount * rule.programmers, needD = rule.teamCount * rule.designers;
  if (progs.length < needP) throw badRequest(`Yetersiz programcı: ${rule.teamCount} takım için ${needP} gerekli, ${progs.length} onaylı katılımcı var.`);
  if (des.length < needD) throw badRequest(`Yetersiz tasarımcı: ${rule.teamCount} takım için ${needD} gerekli, ${des.length} onaylı katılımcı var.`);
  const r = rng(seed);
  const names = shuffle(NAMES, r);
  const teams: PlannedTeam[] = Array.from({ length: rule.teamCount }, (_, i) => ({ name: names[i] ?? `Takım ${i + 1}`, members: [] }));
  const deal = (list: Member[]) => shuffle(list, r).forEach((m, i) => teams[i % rule.teamCount].members.push(m));
  deal(progs);
  deal(des);
  return teams;
}

export function confirmedParticipants(eventId: number): Member[] {
  return q.all<Member>(`SELECT u.id user_id, u.name, a.category FROM applications a JOIN users u ON u.id = a.user_id
    WHERE a.event_id = ? AND a.status = 'confirmed' ORDER BY u.id`, eventId);
}

export function applyPlan(eventId: number, byUser: number, seed: number) {
  const ev = q.get('SELECT team_count, team_programmers, team_designers FROM events WHERE id = ?', eventId)!;
  return tx(() => {
    const existing = q.get<{ n: number }>('SELECT COUNT(*) n FROM games WHERE event_id = ?', eventId)!.n;
    if (existing > 0) throw conflict('Oyun teslimi başlamış takımlar yeniden oluşturulamaz.');
    const plan = planTeams(confirmedParticipants(eventId), { teamCount: ev.team_count, programmers: ev.team_programmers, designers: ev.team_designers }, seed);
    const gen = q.run('INSERT INTO team_generations(event_id, by_user, seed, plan, applied) VALUES (?,?,?,?,1)', eventId, byUser, seed, JSON.stringify(plan)).id;
    q.run('DELETE FROM support_tickets WHERE event_id = ?', eventId);
    q.run('DELETE FROM teams WHERE event_id = ?', eventId);
    const colors = ['#6c3cf0', '#19b37a', '#f0433a', '#ffc21a', '#2a9df4', '#ff7ab6', '#8a5a2b', '#00a3a3', '#9b59b6', '#e67e22', '#34495e', '#c0392b'];
    plan.forEach((t, i) => {
      const id = q.run('INSERT INTO teams(event_id, name, color, generation_id) VALUES (?,?,?,?)', eventId, t.name, colors[i % colors.length], gen).id;
      for (const m of t.members) {
        q.run('INSERT INTO team_members(team_id, event_id, user_id, category) VALUES (?,?,?,?)', id, eventId, m.user_id, m.category);
        notify(m.user_id, `Takımın hazır: ${t.name}`, 'Takım çalışma alanına göz at.', `/takim/${id}`);
      }
    });
    audit(byUser, 'teams.generate', 'event', eventId, { seed, generation: gen });
    return gen;
  });
}

/** Gerekçeli manuel değişiklik: üyeyi başka takıma taşır veya çıkarır (ayrılan üyenin yetkileri güncellenir). */
export function moveMember(eventId: number, byUser: number, userId: number, toTeam: number | null, reason: string) {
  if (reason.length < 5) throw badRequest('Değişiklik için gerekçe yazın.');
  tx(() => {
    const cur = q.get('SELECT tm.team_id, tm.category, t.name FROM team_members tm JOIN teams t ON t.id = tm.team_id WHERE tm.event_id = ? AND tm.user_id = ?', eventId, userId);
    if (!cur) throw badRequest('Kişi bu etkinlikte bir takımda değil.');
    q.run('DELETE FROM team_members WHERE event_id = ? AND user_id = ?', eventId, userId);
    if (toTeam) {
      const t = q.get('SELECT id FROM teams WHERE id = ? AND event_id = ?', toTeam, eventId);
      if (!t) throw badRequest('Hedef takım bu etkinliğe ait değil.');
      q.run('INSERT INTO team_members(team_id, event_id, user_id, category) VALUES (?,?,?,?)', toTeam, eventId, userId, cur.category);
    } else {
      // Etkinlikten ayrıldı: katılımcı rolü de kaldırılır → takım alanına erişimi anında kesilir.
      q.run(`DELETE FROM event_roles WHERE user_id = ? AND event_id = ? AND role = 'participant'`, userId, eventId);
      q.run(`UPDATE applications SET status='declined', manual_reason=? WHERE event_id=? AND user_id=?`, reason, eventId, userId);
    }
    q.run('INSERT INTO team_changes(event_id, by_user, reason, detail) VALUES (?,?,?,?)', eventId, byUser, reason,
      JSON.stringify({ userId, from: cur.team_id, to: toTeam }));
    audit(byUser, 'teams.move', 'event', eventId, { userId, from: cur.team_id, to: toTeam, reason });
  });
}

/** Kullanıcının takım üyeliği (yetki kontrolünde kullanılır). */
export const membership = (teamId: number, userId: number) =>
  q.get('SELECT tm.*, t.event_id FROM team_members tm JOIN teams t ON t.id = tm.team_id WHERE tm.team_id = ? AND tm.user_id = ?', teamId, userId);
