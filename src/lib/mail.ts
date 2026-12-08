import { appendFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { q } from '../db/index.js';
import { config } from '../config.js';

/**
 * Outbox deseni: e-posta, iş kaydıyla aynı transaction içinde kuyruğa yazılır.
 * Gönderim hatası iş kaydını (ör. kabul) geri almaz; worker üstel bekleme ile yeniden dener.
 */
export function enqueueMail(to: string, subject: string, body: string) {
  return q.run('INSERT INTO email_outbox(to_addr, subject, body) VALUES (?,?,?)', to, subject, body).id;
}

export const TEMPLATES = {
  applicationReceived: (name: string, ev: string) => [`${ev}: başvurunu aldık`, `Merhaba ${name},\n\n${ev} başvurun kaydedildi. Başvuru süresi boyunca bilgilerini güncelleyebilir, sonucunu panelinden takip edebilirsin.`],
  verifyEmail: (name: string, link: string) => ['Üniversite e-postanı doğrula', `Merhaba ${name},\n\nBaşvurunun değerlendirmeye alınması için e-posta adresini doğrula (bağlantı 48 saat geçerli):\n${link}`],
  accepted: (name: string, ev: string, email: string, link: string, deadline: string) => [`${ev}: kabul edildin!`, `Tebrikler ${name}!\n\n${ev} için kabul edildin. Hesabın açıldı.\nKullanıcı adı: ${email}\nHesabını etkinleştirmek ve parolanı belirlemek için (tek kullanımlık, 72 saat geçerli):\n${link}\n\nKatılımını ${deadline} tarihine kadar panelinden onaylamalısın; aksi halde yerin yedek adaya verilir.`],
  waitlistInvite: (name: string, ev: string) => [`${ev}: yedek listeden davet`, `Merhaba ${name},\n\nBir kontenjan boşaldı ve sıradaki aday sensin. Panelinden katılımını onayla.`],
  reset: (link: string) => ['Parola sıfırlama', `Parolanı sıfırlamak için (tek kullanımlık, 30 dakika geçerli):\n${link}\n\nBu isteği sen yapmadıysan bu e-postayı yok say.`],
  generic: (title: string, body: string) => [title, body],
};

async function transport(to: string, subject: string, body: string) {
  if (config.mailMode === 'fail') throw new Error('SMTP bağlantısı kurulamadı (simülasyon)');
  if (config.mailMode === 'file' || config.mailMode === 'console') {
    const dir = join(config.root, 'data');
    mkdirSync(dir, { recursive: true });
    appendFileSync(join(dir, 'mail.log'), `--- ${new Date().toISOString()}\nTo: ${to}\nSubject: ${subject}\n\n${body}\n\n`);
  }
}

export async function processOutbox(limit = 20) {
  const rows = q.all(`SELECT * FROM email_outbox WHERE status != 'sent' AND attempts < 6 AND next_attempt_at <= datetime('now') ORDER BY id LIMIT ?`, limit);
  for (const m of rows) {
    try {
      await transport(m.to_addr, m.subject, m.body);
      q.run(`UPDATE email_outbox SET status='sent', attempts=attempts+1, sent_at=datetime('now'), last_error=NULL WHERE id=?`, m.id);
    } catch (e) {
      const wait = Math.min(60, 2 ** m.attempts); // dakika
      q.run(`UPDATE email_outbox SET status='failed', attempts=attempts+1, last_error=?, next_attempt_at=datetime('now', ?) WHERE id=?`,
        String((e as Error).message).slice(0, 300), `+${wait} minutes`, m.id);
    }
  }
}

export function notify(userId: number, title: string, body = '', link?: string) {
  q.run('INSERT INTO notifications(user_id, title, body, link) VALUES (?,?,?,?)', userId, title, body, link ?? null);
}
