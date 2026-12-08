import { badRequest } from './errors.js';

type Body = Record<string, unknown>;
const s = (b: Body, k: string) => (typeof b[k] === 'string' ? (b[k] as string).trim() : '');

/** Sunucu tarafı doğrulama yardımcıları: istemci doğrulamasına asla güvenilmez. */
export const v = {
  str(b: Body, k: string, label: string, opts: { min?: number; max?: number; required?: boolean; pattern?: RegExp; msg?: string } = {}) {
    const val = s(b, k);
    const { min = opts.required === false ? 0 : 1, max = 500 } = opts;
    if (!val && opts.required === false) return '';
    if (val.length < min) throw badRequest(`${label} alanı zorunludur.`);
    if (val.length > max) throw badRequest(`${label} en fazla ${max} karakter olabilir.`);
    if (opts.pattern && !opts.pattern.test(val)) throw badRequest(opts.msg ?? `${label} geçerli değil.`);
    return val;
  },
  opt(b: Body, k: string, label: string, max = 2000) { return v.str(b, k, label, { required: false, max }) || null; },
  int(b: Body, k: string, label: string, min: number, max: number) {
    const n = Number(s(b, k));
    if (!Number.isInteger(n) || n < min || n > max) throw badRequest(`${label} ${min}–${max} arasında bir tam sayı olmalı.`);
    return n;
  },
  num(b: Body, k: string, label: string, min: number, max: number) {
    const n = Number(s(b, k).replace(',', '.'));
    if (!Number.isFinite(n) || n < min || n > max) throw badRequest(`${label} ${min}–${max} arasında olmalı.`);
    return n;
  },
  oneOf<T extends string>(b: Body, k: string, label: string, opts: readonly T[]): T {
    const val = s(b, k) as T;
    if (!opts.includes(val)) throw badRequest(`${label} için geçerli bir seçim yapın.`);
    return val;
  },
  url(b: Body, k: string, label: string, required = false) {
    const val = s(b, k);
    if (!val && !required) return null;
    try {
      const u = new URL(val);
      if (!['http:', 'https:'].includes(u.protocol)) throw 0;
      return u.toString().slice(0, 500);
    } catch { throw badRequest(`${label} geçerli bir http(s) bağlantısı olmalı.`); }
  },
  /** <input type=datetime-local> değeri (İstanbul saati) → UTC ISO */
  datetime(b: Body, k: string, label: string, required = true) {
    const val = s(b, k);
    if (!val && !required) return null;
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(val)) throw badRequest(`${label} geçerli bir tarih/saat olmalı.`);
    return new Date(val + ':00+03:00').toISOString();
  },
  color(b: Body, k: string, label: string) {
    return v.str(b, k, label, { pattern: /^#[0-9a-fA-F]{6}$/, msg: `${label} #RRGGBB biçiminde olmalı.` }).toLowerCase();
  },
};

/** UTC ISO → datetime-local (İstanbul) form değeri */
export function toLocalInput(iso?: string | null) {
  if (!iso) return '';
  const d = new Date(new Date(iso).getTime() + 3 * 3600_000);
  return d.toISOString().slice(0, 16);
}
export const nowIso = () => new Date().toISOString();
