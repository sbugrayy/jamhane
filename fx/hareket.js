// Kaydırmaya bağlı hareketler (GSAP + ScrollTrigger + SplitText), Lottie animasyonu
// ve React Bits'teki "Dot Grid" fikrinden uyarlanan etkileşimli nokta ızgarası.
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { SplitText } from 'gsap/SplitText';

gsap.registerPlugin(ScrollTrigger, SplitText);
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const root = document.documentElement;

/* ---------- Kaydırdıkça beliren yazılar ---------- */
function reveals() {
  for (const el of document.querySelectorAll('[data-reveal]')) {
    SplitText.create(el, {
      type: 'lines,words', mask: 'lines', autoSplit: true,
      onSplit: (s) => gsap.from(s.words, {
        yPercent: 115, rotate: 4, opacity: 0, duration: 0.8, ease: 'expo.out', stagger: 0.05,
        scrollTrigger: { trigger: el, start: 'top 88%', once: true },
      }),
    });
  }
}

/* ---------- Farklı hızlarda kayan görseller ---------- */
function parallax() {
  for (const el of document.querySelectorAll('[data-speed]')) {
    const speed = Number(el.dataset.speed) || 0.5;
    const spin = Number(el.dataset.spin) || 0;
    gsap.fromTo(el, { y: speed * 160, rotate: -spin }, {
      y: speed * -160, rotate: spin, ease: 'none',
      scrollTrigger: { trigger: el.closest('[data-parallax]') || el, start: 'top bottom', end: 'bottom top', scrub: 0.6 },
    });
  }
}

/* ---------- Jam yolculuğu: çizgi dolar, adımlar sırayla gelir ---------- */
function journey() {
  const yol = document.querySelector('[data-yol]');
  if (!yol) return;
  gsap.fromTo(yol.querySelector('.yol-cizgi i'), { scaleX: 0 }, {
    scaleX: 1, ease: 'none', scrollTrigger: { trigger: yol, start: 'top 75%', end: 'bottom 60%', scrub: 0.5 },
  });
  gsap.from(yol.querySelectorAll('.yol-adim'), {
    y: 60, opacity: 0, rotate: (i) => (i % 2 ? 3 : -3), duration: 0.7, ease: 'back.out(1.6)', stagger: 0.12,
    scrollTrigger: { trigger: yol, start: 'top 80%', once: true },
  });
}

/* ---------- Lottie: seviye tamam yıldızı (oynatıcı bölüm yaklaşınca yüklenir) ---------- */
function lottieFx() {
  const els = [...document.querySelectorAll('[data-lottie]')];
  const src = document.querySelector('[data-fx-lottie]')?.dataset.fxLottie;
  if (!els.length || !src) return;
  const start = () => {
    const lottie = window.jhLottie;
    for (const el of els) {
      const anim = lottie.loadAnimation({ container: el, renderer: 'svg', loop: false, autoplay: false, path: el.dataset.lottie });
      if (still) { anim.addEventListener('DOMLoaded', () => anim.goToAndStop(anim.totalFrames - 1, true)); continue; }
      ScrollTrigger.create({ trigger: el, start: 'top 85%', onEnter: () => anim.goToAndPlay(0, true), onEnterBack: () => anim.goToAndPlay(0, true) });
      el.closest('.yol-adim')?.addEventListener('pointerenter', () => anim.goToAndPlay(0, true));
    }
  };
  const io = new IntersectionObserver((list) => {
    if (!list.some((e) => e.isIntersecting)) return;
    io.disconnect();
    document.addEventListener('jh:lottie', start, { once: true });
    const s = document.createElement('script'); s.src = src; document.head.append(s);
  }, { rootMargin: '400px 0px' });
  els.forEach((el) => io.observe(el));
}

/* ---------- Etkileşimli nokta ızgarası (React Bits "Dot Grid" uyarlaması) ---------- */
function dotGrid(canvas) {
  const g = canvas.getContext('2d');
  const gap = 26, base = 2, reach = 140;
  let w = 0, h = 0, dots = [], dpr = 1, raf = 0, visible = false;
  const ptr = { x: -9999, y: -9999 };
  const colors = () => { const s = getComputedStyle(canvas); return [s.getPropertyValue('--dot').trim() || '#c9c3e6', s.getPropertyValue('--dot-hot').trim() || '#6c3cf0']; };
  let [cold, hot] = colors();
  const resize = () => {
    const r = canvas.getBoundingClientRect(); dpr = Math.min(devicePixelRatio, 2);
    w = r.width; h = r.height; canvas.width = w * dpr; canvas.height = h * dpr;
    dots = [];
    for (let y = gap / 2; y < h; y += gap) for (let x = gap / 2; x < w; x += gap) dots.push({ x, y, ox: 0, oy: 0, vx: 0, vy: 0 });
    draw();
  };
  const mix = (a, b, t) => {
    const p = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
    try { const A = p(a), B = p(b); return `rgb(${A.map((v, i) => Math.round(v + (B[i] - v) * t)).join(',')})`; } catch { return b; }
  };
  const draw = () => {
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
    let moving = false;
    for (const d of dots) {
      const dx = d.x - ptr.x, dy = d.y - ptr.y, dist = Math.hypot(dx, dy);
      const k = Math.max(0, 1 - dist / reach);
      // yay: nokta yerine döner, imleç yakınken itilir
      d.vx += (-d.ox) * 0.08 + (k ? (dx / (dist || 1)) * k * 0.9 : 0); d.vy += (-d.oy) * 0.08 + (k ? (dy / (dist || 1)) * k * 0.9 : 0);
      d.vx *= 0.82; d.vy *= 0.82; d.ox += d.vx; d.oy += d.vy;
      if (Math.abs(d.vx) + Math.abs(d.vy) > 0.02 || k) moving = true;
      g.fillStyle = k ? mix(cold, hot, k) : cold;
      const s = base + k * 3;
      g.fillRect(d.x + d.ox - s / 2, d.y + d.oy - s / 2, s, s);
    }
    return moving;
  };
  const loop = () => { raf = 0; if (draw() && visible) raf = requestAnimationFrame(loop); };
  const kick = () => { if (!raf && !still) raf = requestAnimationFrame(loop); };
  const host = canvas.parentElement;
  host.addEventListener('pointermove', (e) => { const r = canvas.getBoundingClientRect(); ptr.x = e.clientX - r.left; ptr.y = e.clientY - r.top; kick(); });
  host.addEventListener('pointerleave', () => { ptr.x = ptr.y = -9999; kick(); });
  host.addEventListener('pointerdown', (e) => {
    if (still) return;
    const r = canvas.getBoundingClientRect(), cx = e.clientX - r.left, cy = e.clientY - r.top;
    for (const d of dots) { const dx = d.x - cx, dy = d.y - cy, dist = Math.hypot(dx, dy); if (dist < 260) { const f = (1 - dist / 260) * 14; d.vx += (dx / (dist || 1)) * f; d.vy += (dy / (dist || 1)) * f; } }
    kick();
  });
  new ResizeObserver(resize).observe(canvas);
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) kick(); }).observe(canvas);
  new MutationObserver(() => { [cold, hot] = colors(); draw(); }).observe(root, { attributes: true, attributeFilter: ['data-theme'] });
}

lottieFx();
for (const c of document.querySelectorAll('canvas[data-dotgrid]')) dotGrid(c);
if (!still) {
  root.classList.add('fx-hazir');
  (document.fonts?.ready ?? Promise.resolve()).then(() => { reveals(); parallax(); journey(); ScrollTrigger.refresh(); });
}
