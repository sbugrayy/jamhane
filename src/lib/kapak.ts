// Kapak görseli yüklenmemiş oyunlar için addan türetilen piksel "uzaylı" kapak.
// Aynı ad hep aynı deseni verir; renk CSS'teki takım renginden (currentColor) gelir.
import { raw, type Safe } from './html.js';

const W = 10, H = 8;

function tohum(s: string): () => number {
  let h = 2166136261;
  for (const ch of s) { h ^= ch.codePointAt(0)!; h = Math.imul(h, 16777619); }
  let x = h >>> 0 || 1;
  return () => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; };
}

export function pikselKapak(ad: string): Safe {
  const r = tohum(ad.trim().toLocaleLowerCase('tr-TR'));
  const dolu: string[] = [], acik: string[] = [];
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W / 2; x++) {
      const k = r();
      if (k < 0.48) continue;
      const hedef = k > 0.86 ? acik : dolu;
      hedef.push(`M${x} ${y}h1v1h-1z`, `M${W - 1 - x} ${y}h1v1h-1z`);
    }
  }
  // Yalnızca sayılardan oluşan yol verisi: kullanıcı girdisi SVG'ye hiç yazılmıyor.
  return raw(`<svg class="tile-kapak" viewBox="-3 -2 16 12" aria-hidden="true" shape-rendering="crispEdges">`
    + `<path fill="currentColor" d="${dolu.join('')}"/><path fill="#fff" d="${acik.join('')}"/></svg>`);
}
