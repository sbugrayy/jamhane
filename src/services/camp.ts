import { q, tx, type Row } from '../db/index.js';
import { badRequest, conflict, notFound } from '../lib/errors.js';
import { audit, hmac, safeEqual } from '../lib/security.js';

/* ---------- Ücret ve hakediş ---------- */

/** En spesifik tarife: kişi+eğitim > kişi > eğitim > rol varsayılanı. En yeni kayıt geçerlidir. */
export function resolveRate(eventId: number, trainingId: number, userId: number, role: string): number {
  const r = q.get<{ hourly_kurus: number }>(`SELECT hourly_kurus FROM rates WHERE event_id = ? AND role = ?
      AND (user_id = ? OR user_id IS NULL) AND (training_id = ? OR training_id IS NULL)
    ORDER BY (user_id IS NOT NULL) * 2 + (training_id IS NOT NULL) DESC, id DESC LIMIT 1`, eventId, role, userId, trainingId);
  if (!r) throw badRequest(`${role === 'trainer' ? 'Eğitmen' : 'Yardımcı eğitmen'} için tanımlı ücret tarifesi yok.`);
  return r.hourly_kurus;
}
export const calcAmount = (minutes: number, hourly: number) => Math.round((minutes * hourly) / 60);

/**
 * Organizatör gerçekleşen süreyi onaylar → eğitimin tüm görevlileri için hakediş oluşur.
 * Onaylanmış/ödenmiş hakedişler sessizce değiştirilmez; yalnızca gerekçeli düzeltme ile (adjustPayout).
 */
export function approveDuration(trainingId: number, minutes: number, byUser: number) {
  if (!Number.isInteger(minutes) || minutes < 0 || minutes > 24 * 60) throw badRequest('Süre 0–1440 dakika olmalı.');
  return tx(() => {
    const t = q.get('SELECT * FROM trainings WHERE id = ?', trainingId);
    if (!t) throw notFound();
    if (t.approved_at) throw conflict('Bu eğitimin süresi zaten onaylandı. Değişiklik için hakediş düzeltmesi yapın.');
    q.run(`UPDATE trainings SET actual_minutes = ?, approved_by = ?, approved_at = datetime('now') WHERE id = ?`, minutes, byUser, trainingId);
    const staff = q.all('SELECT user_id, role FROM training_staff WHERE training_id = ?', trainingId);
    for (const s of staff) {
      const rate = resolveRate(t.event_id, trainingId, s.user_id, s.role);
      q.run(`INSERT INTO payouts(training_id, user_id, role, minutes, hourly_kurus, amount_kurus, status) VALUES (?,?,?,?,?,?,'approved')`,
        trainingId, s.user_id, s.role, minutes, rate, calcAmount(minutes, rate));
    }
    audit(byUser, 'training.approve_duration', 'training', trainingId, { minutes, staff: staff.length });
  });
}

export function adjustPayout(payoutId: number, newMinutes: number, reason: string, byUser: number) {
  if (reason.trim().length < 5) throw badRequest('Düzeltme gerekçesi zorunludur.');
  tx(() => {
    const p = q.get('SELECT * FROM payouts WHERE id = ?', payoutId);
    if (!p) throw notFound();
    if (p.status === 'paid') throw conflict('Ödenmiş hakediş düzeltilemez; yeni bir düzeltme kaydı açın.');
    // Tarife "snapshot" olarak korunur: düzeltme yeni tarifeyi DEĞİL, onaylı tarifeyi kullanır.
    const amount = calcAmount(newMinutes, p.hourly_kurus);
    q.run('UPDATE payouts SET minutes = ?, amount_kurus = ? WHERE id = ?', newMinutes, amount, payoutId);
    q.run('INSERT INTO payout_adjustments(payout_id, by_user, old_minutes, new_minutes, old_amount, new_amount, reason) VALUES (?,?,?,?,?,?,?)',
      payoutId, byUser, p.minutes, newMinutes, p.amount_kurus, amount, reason);
    audit(byUser, 'payout.adjust', 'payout', payoutId, { from: p.minutes, to: newMinutes, reason });
  });
}

export function markPaid(payoutId: number, note: string, byUser: number) {
  tx(() => {
    const r = q.run(`UPDATE payouts SET status='paid', paid_at=datetime('now'), payment_note=? WHERE id=? AND status='approved'`, note, payoutId);
    if (!r.changes) throw conflict('Yalnızca onaylı hakedişler ödendi olarak işaretlenebilir.');
    audit(byUser, 'payout.paid', 'payout', payoutId, { note });
  });
}

/* ---------- Yoklama ---------- */

/** Süreli QR: imzalı belirteç (eğitim + son geçerlilik). Sunucu sırrı olmadan üretilemez. */
export function qrToken(trainingId: number, ttlSec = 60): string {
  const exp = Math.floor(Date.now() / 1000) + ttlSec;
  const payload = `${trainingId}.${exp}`;
  return `${payload}.${hmac('qr:' + payload)}`;
}
export function verifyQr(token: string): number {
  const [tid, exp, sig] = token.split('.');
  if (!tid || !exp || !sig || !safeEqual(hmac(`qr:${tid}.${exp}`), sig)) throw badRequest('Geçersiz QR kodu.');
  if (Number(exp) < Date.now() / 1000) throw badRequest('QR kodunun süresi doldu. Ekrandaki güncel kodu okutun.');
  return Number(tid);
}

export function checkIn(token: string, userId: number) {
  const trainingId = verifyQr(token);
  return tx(() => {
    const t = q.get('SELECT * FROM trainings WHERE id = ?', trainingId)!;
    const isP = q.get(`SELECT 1 FROM event_roles WHERE user_id = ? AND event_id = ? AND role = 'participant'`, userId, t.event_id);
    if (!isP) throw badRequest('Bu eğitimin katılımcısı değilsin.');
    const start = new Date(t.starts_at).getTime();
    const status = Date.now() > start + 15 * 60_000 ? 'late' : 'present';
    try {
      const id = q.run(`INSERT INTO attendance(training_id, user_id, status, method) VALUES (?,?,?,'qr')`, trainingId, userId, status).id;
      q.run('INSERT INTO attendance_log(attendance_id, by_user, old_status, new_status, reason) VALUES (?,?,NULL,?,?)', id, userId, status, 'QR');
    } catch (e) {
      if (String(e).includes('UNIQUE')) throw conflict('Bu eğitim için yoklaman zaten alınmış.');
      throw e;
    }
    return { training: t.title, status };
  });
}

export function setAttendance(trainingId: number, userId: number, status: string, byUser: number, reason: string) {
  if (!['present', 'late', 'excused', 'absent'].includes(status)) throw badRequest('Geçersiz durum');
  tx(() => {
    const cur = q.get('SELECT id, status FROM attendance WHERE training_id = ? AND user_id = ?', trainingId, userId);
    let id: number;
    if (cur) {
      if (cur.status === status) return;
      q.run('UPDATE attendance SET status = ?, method = ? WHERE id = ?', status, 'manual', cur.id);
      id = cur.id;
    } else id = q.run(`INSERT INTO attendance(training_id, user_id, status, method) VALUES (?,?,?,'manual')`, trainingId, userId, status).id;
    q.run('INSERT INTO attendance_log(attendance_id, by_user, old_status, new_status, reason) VALUES (?,?,?,?,?)', id, byUser, cur?.status ?? null, status, reason || 'manuel');
  });
}

/**
 * Devam oranı: geçmiş eğitimler üzerinden. Var=1, geç=0.75 (yarım değil, yapılandırılabilir eşikle birlikte),
 * mazeretli eğitimler paydadan düşülür.
 */
export function attendanceRate(eventId: number, userId: number) {
  const rows = q.all<Row>(`SELECT t.id, a.status FROM trainings t LEFT JOIN attendance a ON a.training_id = t.id AND a.user_id = ?
    WHERE t.event_id = ? AND t.starts_at <= ?`, userId, eventId, new Date().toISOString());
  let num = 0, den = 0, absent = 0;
  for (const r of rows) {
    if (r.status === 'excused') continue;
    den++;
    if (r.status === 'present') num += 1;
    else if (r.status === 'late') num += 0.75;
    else absent++;
  }
  return { rate: den ? Math.round((num / den) * 100) : 100, sessions: rows.length, absent };
}

/* ---------- Yaratıcı girdiler ---------- */
export interface CreativeSlot { kind: 'concept' | 'color' | 'sentence' | string; label: string; count: number }
export function creativeSlots(ev: Row): CreativeSlot[] {
  try { return JSON.parse(ev.creative_config); } catch { return []; }
}
/** Takım kurulmadan diğerlerinin girdileri gizlidir; sonrasında yalnızca aynı takımdakiler görür. */
export function visibleCreativeInputs(eventId: number, viewerId: number) {
  const team = q.get('SELECT team_id FROM team_members WHERE event_id = ? AND user_id = ?', eventId, viewerId);
  if (!team) return q.all('SELECT c.*, u.name FROM creative_inputs c JOIN users u ON u.id=c.user_id WHERE c.event_id = ? AND c.user_id = ? ORDER BY kind, idx', eventId, viewerId);
  return q.all(`SELECT c.*, u.name FROM creative_inputs c JOIN users u ON u.id = c.user_id
    WHERE c.event_id = ? AND c.user_id IN (SELECT user_id FROM team_members WHERE team_id = ?) ORDER BY u.name, kind, idx`, eventId, team.team_id);
}
