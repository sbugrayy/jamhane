import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { config } from '../config.js';

// Statik dosyalar 7 gün önbellekte tutulur. Adres dosya içeriğinin özetini taşıdığı için
// her dağıtımda değişen dosya yeni adresle istenir; tarayıcı eski CSS/JS ile kalmaz.
const cache = new Map<string, string>();
const memo = process.env.NODE_ENV === 'production';

/** "/static/app.css" → "/static/app.css?v=3f9a1c2b0d" */
export function asset(path: string): string {
  const hit = memo && cache.get(path);
  if (hit) return hit;
  let url = path;
  try {
    const file = join(config.root, 'public', path.replace(/^\/static\//, ''));
    url = `${path}?v=${createHash('sha256').update(readFileSync(file)).digest('hex').slice(0, 10)}`;
  } catch { /* dosya yoksa (ör. fx paketi derlenmemiş) sürümsüz adres */ }
  if (memo) cache.set(path, url);
  return url;
}
