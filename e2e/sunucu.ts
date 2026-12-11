// Uçtan uca testler için ayrı veritabanı ve dosya klasörüyle, demo verisi yüklenmiş bir sunucu başlatır.
// Geliştirme veritabanına (data/jamhane.db) dokunmaz. Playwright bunu webServer olarak çalıştırır.
import { join } from 'node:path';
import { rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const root = join(import.meta.dirname, '..');
process.env.DB_PATH = join(root, 'data', 'e2e.db');
process.env.UPLOAD_DIR = join(root, 'data', 'e2e-storage');
process.env.PORT ??= '4100';
process.env.GAMES_PORT ??= '4101';
process.env.MAIL_MODE = 'console';
rmSync(process.env.UPLOAD_DIR, { recursive: true, force: true });

// Demo verisi ayrı süreçte yüklenir: seed betiği işi bitince veritabanı bağlantısını kapatır.
execFileSync(process.execPath, ['--import', 'tsx', join(root, 'src', 'db', 'seed.ts')], { env: process.env, stdio: 'inherit' });
await import('../src/server.js');
