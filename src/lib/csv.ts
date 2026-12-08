/** CSV üretimi: Excel'de formül enjeksiyonuna (=, +, -, @) karşı hücreler etkisizleştirilir. UTF-8 BOM ile Türkçe karakterler doğru açılır. */
export function toCsv(rows: Array<Record<string, unknown>>): string {
  if (!rows.length) return '﻿';
  const cols = Object.keys(rows[0]);
  const cell = (v: unknown) => {
    let s = v === null || v === undefined ? '' : String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return /[";\n,]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return '﻿' + [cols.join(';'), ...rows.map((r) => cols.map((c) => cell(r[c])).join(';'))].join('\r\n');
}
