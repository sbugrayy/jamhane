import multer from 'multer';
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { join, extname } from 'node:path';
import { randomBytes } from 'node:crypto';
import { inflateRawSync } from 'node:zlib';
import { config } from '../config.js';
import { badRequest } from './errors.js';

// Özel dosyalar (transkript) ve genel dosyalar (medya) ayrı klasörlerde; hiçbiri statik olarak servis edilmez.
export const DIRS = {
  private: join(config.uploadDir, 'private'),
  public: join(config.uploadDir, 'public'),
  games: join(config.uploadDir, 'games'),
};
for (const d of Object.values(DIRS)) mkdirSync(d, { recursive: true });

export const memUpload = (maxBytes: number) => multer({ storage: multer.memoryStorage(), limits: { fileSize: maxBytes, files: 1, fields: 60 } });

type Kind = 'pdf' | 'image' | 'zip';
const SIGNATURES: Record<Kind, Array<{ ext: string; magic: number[]; mime: string }>> = {
  pdf: [{ ext: '.pdf', magic: [0x25, 0x50, 0x44, 0x46, 0x2d], mime: 'application/pdf' }],
  image: [
    { ext: '.png', magic: [0x89, 0x50, 0x4e, 0x47], mime: 'image/png' },
    { ext: '.jpg', magic: [0xff, 0xd8, 0xff], mime: 'image/jpeg' },
    { ext: '.webp', magic: [0x52, 0x49, 0x46, 0x46], mime: 'image/webp' },
  ],
  zip: [{ ext: '.zip', magic: [0x50, 0x4b, 0x03, 0x04], mime: 'application/zip' }],
};

/** İçerik (magic byte) tabanlı tür doğrulaması: uzantı/MIME'a güvenilmez. */
export function sniff(buf: Buffer, kind: Kind) {
  const hit = SIGNATURES[kind].find((s) => s.magic.every((b, i) => buf[i] === b));
  if (!hit) throw badRequest(kind === 'pdf' ? 'Transkript geçerli bir PDF olmalı.' : kind === 'image' ? 'Yalnızca PNG, JPEG veya WebP görsel yüklenebilir.' : 'Oyun dosyası ZIP olmalı.');
  if (kind === 'pdf') {
    const head = buf.subarray(0, Math.min(buf.length, 2_000_000)).toString('latin1');
    // Basit zararlı içerik kontrolü: gömülü JavaScript / otomatik eylem içeren PDF'ler reddedilir.
    if (/\/JavaScript|\/JS\s|\/Launch|\/EmbeddedFile/i.test(head)) throw badRequest('PDF içinde izin verilmeyen etkin içerik (script/gömülü dosya) bulundu.');
  }
  return hit;
}

/** Güvenli dosya adı: kullanıcı adı yerine rastgele kimlik; yol enjeksiyonu imkânsız. */
export function storeFile(buf: Buffer, kind: Kind, area: 'private' | 'public'): string {
  const { ext } = sniff(buf, kind);
  const name = randomBytes(16).toString('hex') + ext;
  writeFileSync(join(DIRS[area], name), buf, { flag: 'wx' });
  return name;
}
export const SAFE_NAME = /^[a-f0-9]{32}\.(pdf|png|jpg|webp)$/;
export function readStored(area: 'private' | 'public', name: string): Buffer {
  if (!SAFE_NAME.test(name)) throw badRequest('Geçersiz dosya');
  return readFileSync(join(DIRS[area], name));
}

/**
 * HTML5 oyun ZIP'ini güvenli biçimde açar: yol geçişi (zip slip), sembolik bağlantı, dosya sayısı
 * ve toplam boyut (zip bombası) kontrolleri yapılır. Yalnızca statik web varlıklarına izin verilir.
 */
const GAME_EXT = new Set(['.html', '.js', '.css', '.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg', '.json', '.wasm', '.mp3', '.ogg', '.wav', '.txt', '.data', '.ttf', '.woff', '.woff2', '.ico']);
export function extractGameZip(buf: Buffer): string {
  sniff(buf, 'zip');
  const eocd = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  if (eocd < 0) throw badRequest('ZIP dosyası bozuk.');
  const count = buf.readUInt16LE(eocd + 10);
  let off = buf.readUInt32LE(eocd + 16);
  if (count > 500) throw badRequest('ZIP içinde çok fazla dosya var (en fazla 500).');
  const dirName = randomBytes(12).toString('hex');
  const base = join(DIRS.games, dirName);
  let total = 0, hasIndex = false;
  const entries: Array<{ name: string; data: Buffer }> = [];
  for (let i = 0; i < count; i++) {
    if (buf.readUInt32LE(off) !== 0x02014b50) throw badRequest('ZIP dizini bozuk.');
    const method = buf.readUInt16LE(off + 10);
    const csize = buf.readUInt32LE(off + 20);
    const usize = buf.readUInt32LE(off + 24);
    const nlen = buf.readUInt16LE(off + 28), elen = buf.readUInt16LE(off + 30), clen = buf.readUInt16LE(off + 32);
    const extAttr = buf.readUInt32LE(off + 38);
    const lho = buf.readUInt32LE(off + 42);
    const name = buf.subarray(off + 46, off + 46 + nlen).toString('utf8');
    off += 46 + nlen + elen + clen;
    if (name.endsWith('/')) continue;
    if (((extAttr >>> 16) & 0o170000) === 0o120000) throw badRequest('ZIP içinde sembolik bağlantıya izin verilmez.');
    const norm = name.replace(/\\/g, '/');
    if (norm.startsWith('/') || norm.split('/').some((p) => p === '..' || p === '') || /[:\0]/.test(norm)) throw badRequest('ZIP içinde güvenli olmayan dosya yolu: ' + name.slice(0, 60));
    if (!GAME_EXT.has(extname(norm).toLowerCase())) throw badRequest('İzin verilmeyen dosya türü: ' + extname(norm));
    total += usize;
    if (total > 150 * 1024 * 1024) throw badRequest('Açılmış oyun boyutu 150 MB sınırını aşıyor.');
    const lnlen = buf.readUInt16LE(lho + 26), lelen = buf.readUInt16LE(lho + 28);
    const raw = buf.subarray(lho + 30 + lnlen + lelen, lho + 30 + lnlen + lelen + csize);
    const data = method === 0 ? raw : method === 8 ? inflateRawSync(raw, { maxOutputLength: usize + 1 }) : (() => { throw badRequest('Desteklenmeyen sıkıştırma.'); })();
    if (data.length !== usize) throw badRequest('ZIP boyut bilgisi tutarsız.');
    if (norm.toLowerCase() === 'index.html') hasIndex = true;
    entries.push({ name: norm, data });
  }
  if (!hasIndex) throw badRequest('HTML5 oyun ZIP kökünde index.html bulunmalı.');
  for (const e of entries) {
    const p = join(base, e.name);
    mkdirSync(join(p, '..'), { recursive: true });
    writeFileSync(p, e.data);
  }
  return dirName;
}
