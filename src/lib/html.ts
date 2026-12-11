import { asset } from './asset.js';

// Otomatik kaçışlı HTML şablon motoru: tüm interpolasyonlar varsayılan olarak escape edilir (XSS koruması).
export class Safe {
  constructor(public readonly s: string) {}
  toString() { return this.s; }
}
const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (v: unknown) => String(v ?? '').replace(/[&<>"']/g, (c) => ESC[c]);

function render(v: unknown): string {
  if (v === null || v === undefined || v === false) return '';
  if (v instanceof Safe) return v.s;
  if (Array.isArray(v)) return v.map(render).join('');
  return esc(v);
}
export function html(strings: TemplateStringsArray, ...vals: unknown[]): Safe {
  let out = strings[0];
  for (let i = 0; i < vals.length; i++) out += render(vals[i]) + strings[i + 1];
  return new Safe(out);
}
export const raw = (s: string) => new Safe(s);

/** Yalnızca http(s) bağlantılara izin verir (javascript: URL'lerine karşı). */
export function safeUrl(u: unknown): string {
  const s = String(u ?? '').trim();
  return /^https?:\/\//i.test(s) ? s : '#';
}

/** Kullanıcı metnini paragraf/satır sonlarıyla güvenle gösterir. */
export const para = (t: unknown) => raw(esc(t).split(/\n{2,}/).map((p) => `<p>${p.replace(/\n/g, '<br>')}</p>`).join(''));

const TZ = 'Europe/Istanbul';
export function fmtDate(iso?: string | null, withTime = true): string {
  if (!iso) return '—';
  const d = new Date(iso.includes('T') || iso.endsWith('Z') ? iso : iso.replace(' ', 'T') + 'Z');
  if (isNaN(+d)) return '—';
  return d.toLocaleString('tr-TR', { timeZone: TZ, day: '2-digit', month: 'short', year: 'numeric', ...(withTime ? { hour: '2-digit', minute: '2-digit' } : {}) });
}
export const money = (kurus: number) => (kurus / 100).toLocaleString('tr-TR', { style: 'currency', currency: 'TRY' });

export const STATUS_TR: Record<string, string> = {
  submitted: 'Değerlendirmede', accepted: 'Kabul — onay bekliyor', waitlisted: 'Yedek', rejected: 'Reddedildi',
  confirmed: 'Katılım onaylandı', declined: 'Katılmayacak', expired: 'Süresi doldu',
  pending: 'Ödeme bekliyor', approved: 'Onaylandı', paid: 'Ödendi',
  draft: 'Taslak', published: 'Yayında', archived: 'Arşiv',
  present: 'Var', late: 'Geç', excused: 'Mazeretli', absent: 'Yok',
  programmer: 'Programcı', designer: 'Tasarımcı', open: 'Açık', claimed: 'İlgileniliyor', resolved: 'Çözüldü',
  organizer: 'Organizatör', trainer: 'Eğitmen', assistant: 'Yrd. Eğitmen', jury: 'Jüri', participant: 'Katılımcı',
  todo: 'Yapılacak', doing: 'Sürüyor', done: 'Bitti', sent: 'Gönderildi', failed: 'Başarısız',
};
export const tr = (k: string) => STATUS_TR[k] ?? k;
export const chip = (k: string) => html`<span class="chip chip-${k}">${tr(k)}</span>`;

export const PHASES = [
  { key: 'application', label: 'Başvuru', icon: '✎' },
  { key: 'selection', label: 'Seçim', icon: '⚖' },
  { key: 'training', label: 'Kamp', icon: '⌨' },
  { key: 'jam', label: 'Jam', icon: '⚡' },
  { key: 'judging', label: 'Jüri', icon: '★' },
  { key: 'completed', label: 'Arşiv', icon: '⌂' },
] as const;

/** İmza öğe: etkinlik yaşam döngüsü bir oyun "bölüm haritası" olarak çizilir. */
export function levelMap(phase: string, vtName?: string): Safe {
  const idx = PHASES.findIndex((p) => p.key === phase);
  return html`<ol class="levelmap" aria-label="Etkinlik aşamaları" ${vtName ? raw(`style="view-transition-name:${vtName.replace(/[^a-z0-9-]/gi, '')}"`) : ''}>
    ${PHASES.map((p, i) => html`<li class="lvl ${i < idx ? 'cleared' : i === idx ? 'current' : 'locked'}" ${i === idx ? raw('aria-current="step"') : ''}>
      <span class="lvl-node" aria-hidden="true">${i < idx ? '✓' : p.icon}</span>
      <span class="lvl-label"><small>Bölüm ${i + 1}</small>${p.label}</span>
    </li>`)}
  </ol>`;
}

export function countdown(iso: string | null | undefined, label: string): Safe {
  if (!iso) return html``;
  return html`<div class="countdown" data-countdown="${new Date(iso.replace(' ', 'T') + (iso.endsWith('Z') || iso.includes('+') ? '' : 'Z')).toISOString()}">
    <span class="cd-label">${label}</span><span class="cd-val" aria-live="polite">--:--:--</span></div>`;
}

export function meter(value: number, max: number, label: string, warn?: number): Safe {
  const pct = max > 0 ? Math.round((value / max) * 100) : 0;
  return html`<div class="meter ${warn !== undefined && pct < warn ? 'warn' : ''}" role="meter" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100" aria-label="${label}">
    <div class="meter-bar"><span style="width:${Math.min(100, pct)}%"></span></div><b>${pct}%</b></div>`;
}

export function empty(msg: string, icon = '◇'): Safe {
  return html`<div class="empty"><span aria-hidden="true">${icon}</span><p>${msg}</p></div>`;
}

export interface Theme { primary_color: string; accent_color: string; bg_color: string; font: string; pattern: string; layout?: string }
export const FONTS = ['Bricolage Grotesque', 'Space Grotesk', 'Fraunces', 'Unbounded', 'Rubik', 'Sora'];
export const PATTERNS = ['dots', 'grid', 'waves', 'none'];
const HEX = /^#[0-9a-fA-F]{6}$/;
export function themeStyle(t?: Theme | null): string {
  if (!t) return '';
  const c = (v: string, d: string) => (HEX.test(v) ? v : d);
  const font = FONTS.includes(t.font) ? t.font : FONTS[0];
  return `--brand:${c(t.primary_color, '#6c3cf0')};--accent:${c(t.accent_color, '#ffc21a')};--paper-ev:${c(t.bg_color, '#eef2f7')};--font-display:'${font}';`;
}

const DEFAULT_DESCRIPTION = 'Balıkesir Üniversitesi oyun geliştirme kampı ve game jam platformu: başvuru, eğitim kampı, takımlar, jam teslimi, jüri ve oyun arşivi.';

export interface LayoutCtx {
  title: string;
  user?: { id: number; name: string; is_admin: number } | null;
  csrf?: string;
  flash?: { kind: string; msg: string } | null;
  theme?: Theme | null;
  unread?: number;
  bodyClass?: string;
  description?: string;
}

export function layout(ctx: LayoutCtx, body: Safe): string {
  const font = ctx.theme && FONTS.includes(ctx.theme.font) ? ctx.theme.font : null;
  const fontsUrl = `https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,400;12..96,600;12..96,800&family=Silkscreen&family=JetBrains+Mono:wght@400;600${font && font !== 'Bricolage Grotesque' ? '&family=' + font.replace(/ /g, '+') + ':wght@400;700;800' : ''}&display=swap`;
  const u = ctx.user;
  return '<!doctype html>' + html`<html lang="tr">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${ctx.title} | JAMHANE</title>
<meta name="description" content="${ctx.description ?? DEFAULT_DESCRIPTION}">
<meta name="color-scheme" content="light dark">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="preload" as="style" href="${fontsUrl}" data-fonts>
<noscript><link rel="stylesheet" href="${fontsUrl}"></noscript>
<link rel="stylesheet" href="${asset('/static/app.css')}">
${body.s.includes('data-player') ? raw(`<link rel="stylesheet" href="${asset('/static/player.css')}">`) : ''}
<link rel="icon" href="${asset('/static/favicon.svg')}" type="image/svg+xml">
<script src="${asset('/static/theme-init.js')}"></script>
</head>
<body class="${ctx.bodyClass ?? ''} pat-${ctx.theme?.pattern ?? 'dots'}" style="${themeStyle(ctx.theme)}">
<a class="skip" href="#main">İçeriğe geç</a>
<header class="topbar">
  <a class="logo" href="/" aria-label="JAMHANE ana sayfa"><span class="logo-cart" aria-hidden="true"></span><span>JAM<b>HANE</b></span></a>
  <button class="navtoggle" aria-expanded="false" aria-controls="nav" data-navtoggle>Menü</button>
  <nav id="nav" class="nav">
    <a href="/">Etkinlikler</a>
    <a href="/oyunlar">Oyunlar</a>
    <a href="/arsiv">Arşiv</a>
    <a href="/dogrula">Belge doğrula</a>
    ${u ? html`<a href="/panel">Panelim</a>
      ${u.is_admin ? html`<a href="/yonetim">Yönetim</a>` : ''}
      <a href="/bildirimler" class="bell" aria-label="Bildirimler${ctx.unread ? `, ${ctx.unread} okunmamış` : ''}">◔${ctx.unread ? html`<i>${ctx.unread}</i>` : ''}</a>
      <form method="post" action="/cikis" class="inline"><input type="hidden" name="_csrf" value="${ctx.csrf}"><button class="linkbtn">Çıkış</button></form>`
    : html`<a href="/giris" class="btn btn-sm">Giriş</a>`}
    <button class="themetoggle" data-themetoggle aria-label="Açık/koyu tema değiştir" title="Tema">◐</button>
  </nav>
</header>
${ctx.flash ? html`<div class="flash flash-${ctx.flash.kind}" role="status">${ctx.flash.msg}</div>` : ''}
<main id="main" tabindex="-1">${body}</main>
<div class="bahce" aria-hidden="true"><canvas data-bahce></canvas></div>
<footer class="foot">
  <span>JAMHANE, Balıkesir Üniversitesi oyun geliştirme kampı ve game jam platformu</span>
</footer>
<script src="${asset('/static/app.js')}" defer></script>
<script src="${asset('/static/bahce.js')}" defer></script>
${body.s.includes('data-fx') ? raw(`<script src="${asset('/static/fx/hareket.min.js')}" defer></script><script src="${asset('/static/fx/sahne.min.js')}" defer></script>`) : ''}
</body></html>`.s;
}

// Form yardımcıları
export const csrfField = (t?: string) => html`<input type="hidden" name="_csrf" value="${t}">`;
export function field(label: string, name: string, opts: { type?: string; value?: unknown; required?: boolean; hint?: string; attrs?: string; textarea?: boolean } = {}): Safe {
  const id = 'f_' + name;
  const req = opts.required ? raw(' required aria-required="true"') : '';
  const extra = raw(opts.attrs ?? '');
  const ctl = opts.textarea
    ? html`<textarea id="${id}" name="${name}" ${req} ${extra}>${opts.value ?? ''}</textarea>`
    : html`<input id="${id}" name="${name}" type="${opts.type ?? 'text'}" value="${opts.value ?? ''}" ${req} ${extra}>`;
  return html`<div class="field"><label for="${id}">${label}${opts.required ? html`<span class="req" aria-hidden="true">*</span>` : ''}</label>${ctl}${opts.hint ? html`<small class="hint">${opts.hint}</small>` : ''}</div>`;
}
export function select(label: string, name: string, options: Array<[string | number, string]>, value?: unknown, required = true, attrs = ''): Safe {
  return html`<div class="field"><label for="f_${name}">${label}${required ? html`<span class="req" aria-hidden="true">*</span>` : ''}</label>
    <select id="f_${name}" name="${name}" ${required ? raw('required') : ''} ${raw(attrs)}>
      <option value="">Seçiniz…</option>
      ${options.map(([v, l]) => html`<option value="${v}" ${String(v) === String(value ?? '') ? raw('selected') : ''}>${l}</option>`)}
    </select></div>`;
}
