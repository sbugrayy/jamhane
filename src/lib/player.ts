import { config } from '../config.js';
import { html, raw, type Safe } from './html.js';

/**
 * HTML5 oyun kabini. Oyun ayrı origin'de ve sandbox'lı iframe'de çalışır (allow-same-origin YOK).
 * İframe kullanıcı "Başlat"a basana kadar yüklenmez: sayfa hızlı açılır, ses/oyun kendiliğinden başlamaz.
 * Oyun ↔ kabin iletişimi yalnızca postMessage ile ve yalnızca şu mesajlarla olur:
 *   kabin → oyun: {type:'jamhane:pause'} | {type:'jamhane:resume'}
 *   oyun → kabin: {type:'jamhane:score', score:number} | {type:'jamhane:over', score:number}
 * Oyun bu köprüyü desteklemese de kabin çalışır (skor göstergesi boş kalır).
 */
/** Oyun satırı: id, title, team ve isteğe bağlı color, instructions alanları kullanılır. */
export type PlayerGame = Record<string, any>;

const KEYSETS: Array<[RegExp, string[]]> = [
  [/ok tuş|yön tuş/i, ['←', '↑', '↓', '→']],
  [/wasd/i, ['W', 'A', 'S', 'D']],
  [/boşluk|space/i, ['Boşluk']],
  [/enter/i, ['Enter']],
  [/fare|tıkla|mouse/i, ['Fare']],
];

/** Oyun talimatından tuş kılavuzu çıkarır (yalnızca görsel ipucu). */
export function keyHints(instructions?: string | null): string[] {
  const out: string[] = [];
  for (const [re, keys] of KEYSETS) if (re.test(instructions ?? '')) out.push(...keys);
  return out;
}

export function gamePlayer(g: PlayerGame, html5Dir: string, scoreUrl?: string): Safe {
  const src = `${config.gamesOrigin}/${html5Dir}/index.html`;
  const keys = keyHints(g.instructions);
  return html`<link rel="stylesheet" href="/static/player.css">
  <div class="cab" data-player data-src="${src}" data-game="${g.id}" ${scoreUrl ? raw(`data-score-url="${scoreUrl}"`) : ''} style="--team:${g.color ?? '#6c3cf0'}">
    <div class="cab-marquee">
      <span class="cab-bulbs" aria-hidden="true"></span>
      <b class="cab-title">${g.title}</b>
      <span class="cab-team">${g.team}</span>
    </div>
    <div class="cab-bezel">
      <div class="cab-screen" data-screen>
        <iframe title="${g.title} oyunu" data-frame hidden sandbox="allow-scripts allow-pointer-lock" allow="fullscreen; gamepad; autoplay" referrerpolicy="no-referrer"></iframe>
        <noscript><iframe title="${g.title} oyunu" src="${src}" sandbox="allow-scripts allow-pointer-lock" referrerpolicy="no-referrer"></iframe></noscript>
        <div class="cab-attract" data-attract>
          <p class="cab-coin">Jeton at</p>
          <p class="cab-big">${g.title}</p>
          <button type="button" class="btn-insert" data-start><span>Başlat</span></button>
          <p class="cab-press">ya da Enter tuşuna bas</p>
        </div>
        <div class="cab-loading" data-loading hidden role="status">
          <span class="pixload" aria-hidden="true"><i></i><i></i><i></i><i></i></span>
          <p>Kartuş takılıyor</p>
        </div>
        <div class="cab-paused" data-paused hidden>
          <p class="cab-big">Duraklatıldı</p>
          <button type="button" class="btn-insert" data-resume><span>Devam et</span></button>
        </div>
        <div class="cab-over" data-over hidden role="status">
          <p class="cab-coin">Oyun bitti</p>
          <p class="cab-big" data-overscore></p>
        </div>
        <span class="cab-crt" aria-hidden="true"></span>
      </div>
    </div>
    <div class="cab-hud" aria-live="polite">
      <span class="cab-p1" data-state>Hazır</span>
      <span>Skor <output data-score>0</output></span>
      <span>Rekor <output data-best>0</output></span>
      <span>Süre <output data-time>00:00</output></span>
    </div>
    <div class="cab-deck" role="toolbar" aria-label="Oyun kontrolleri">
      <button type="button" class="btn-bracket" data-pause disabled aria-keyshortcuts="P"><span>Duraklat</span></button>
      <button type="button" class="btn-bracket" data-restart disabled><span>Baştan başla</span></button>
      <button type="button" class="btn-bracket" data-crt aria-pressed="true"><span>CRT efekti</span></button>
      <button type="button" class="btn-bracket" data-theater aria-pressed="false"><span>Sinema modu</span></button>
      <button type="button" class="btn-bracket btn-bracket-go" data-fullscreen aria-keyshortcuts="F"><span>Tam ekran</span></button>
    </div>
    ${keys.length ? html`<div class="cab-keys"><span>Kontroller</span>${keys.map((k) => html`<kbd>${k}</kbd>`)}<small>Oyuna tıkla ya da Başlat'a bas; klavye oyuna geçer. P: duraklat, F: tam ekran.</small></div>` : ''}
    <p class="cab-note">Oyun ayrı ve izole bir alan adında çalışır; hesabına veya oturum bilgilerine erişemez.</p>
  </div>
  ${raw('<script src="/static/player.js" defer></script>')}`;
}
