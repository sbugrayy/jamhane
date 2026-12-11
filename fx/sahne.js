// Ana sayfa 3B sahnesi: voksel bir oyun kartuşu ve etrafında dönen piksel küpler.
// Three.js yalnızca gereken parçalarıyla paketlenir (esbuild, ağaç sallama).
import {
  WebGLRenderer, Scene, PerspectiveCamera, Group, Mesh, BoxGeometry, MeshLambertMaterial,
  HemisphereLight, DirectionalLight, Color, CanvasTexture, SRGBColorSpace, NearestFilter,
} from 'three';

const host = document.querySelector('[data-sahne]');
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

function css(name, fallback) {
  const v = getComputedStyle(document.body).getPropertyValue(name).trim();
  return v || fallback;
}

function webglOk() {
  try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch { return false; }
}

function labelTexture(brand, accent, ink) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 192;
  const g = c.getContext('2d');
  g.fillStyle = accent; g.fillRect(0, 0, 256, 192);
  // piksel ufuk çizgisi: dağlar ve güneş
  g.fillStyle = brand; for (let x = 0; x < 256; x += 16) { const h = 40 + Math.round(Math.abs(Math.sin(x * 0.05)) * 50); g.fillRect(x, 192 - h, 16, h); }
  g.fillStyle = '#fff3e0'; g.fillRect(168, 34, 40, 40);
  g.fillStyle = ink; g.font = '800 46px "Bricolage Grotesque", system-ui, sans-serif'; g.textBaseline = 'top'; g.fillText('JAM', 18, 18);
  const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.magFilter = NearestFilter; return t;
}

function build() {
  const brand = css('--brand', '#6c3cf0'), accent = css('--accent', '#ffc21a'), ink = '#1b1f3b';
  const renderer = new WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.outputColorSpace = SRGBColorSpace;
  host.appendChild(renderer.domElement);

  const scene = new Scene();
  const camera = new PerspectiveCamera(32, 1, 0.1, 100);
  camera.position.set(0, 0.4, 11);
  scene.add(new HemisphereLight(0xffffff, new Color(brand), 1.6));
  const sun = new DirectionalLight(0xffffff, 2.2); sun.position.set(4, 6, 8); scene.add(sun);

  const mat = (c) => new MeshLambertMaterial({ color: new Color(c) });
  const box = (w, h, d, m, x, y, z) => { const b = new Mesh(new BoxGeometry(w, h, d), m); b.position.set(x, y, z); return b; };

  // Kartuş gövdesi: üstte çentik, altta pinler, önde etiket
  const cart = new Group();
  const body = mat(brand), dark = mat(ink), gold = mat('#d9a400');
  cart.add(box(3.2, 3.6, 0.7, body, 0, 0, 0));
  cart.add(box(1.0, 0.5, 0.72, body, -1.1, 2.0, 0));
  cart.add(box(1.4, 0.3, 0.72, dark, 0.7, 1.95, 0));
  cart.add(box(2.6, 0.25, 0.5, dark, 0, -1.95, 0));
  for (let i = 0; i < 8; i++) cart.add(box(0.18, 0.22, 0.52, gold, -1.05 + i * 0.3, -2.1, 0));
  const label = new Mesh(new BoxGeometry(2.5, 1.9, 0.05), [mat(accent), mat(accent), mat(accent), mat(accent), new MeshLambertMaterial({ map: labelTexture(brand, accent, ink) }), mat(accent)]);
  label.position.set(0, 0.35, 0.37); cart.add(label);
  for (let i = 0; i < 4; i++) cart.add(box(2.4, 0.08, 0.05, dark, 0, -0.95 - i * 0.18, 0.37));
  scene.add(cart);

  // Yörüngedeki piksel küpler
  const palette = [accent, '#19b37a', '#f0433a', '#2a9df4', brand];
  const bits = [];
  for (let i = 0; i < 9; i++) {
    const s = 0.22 + (i % 3) * 0.1;
    const m = box(s, s, s, mat(palette[i % palette.length]), 0, 0, 0);
    m.userData = { r: 2.9 + (i % 4) * 0.45, a: (i / 9) * Math.PI * 2, y: ((i * 37) % 7) / 7 * 3.6 - 1.8, v: 0.25 + (i % 5) * 0.06 };
    bits.push(m); scene.add(m);
  }

  const size = () => {
    const w = host.clientWidth, h = host.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
    camera.position.z = w < 420 ? 13 : 11;
  };
  size(); new ResizeObserver(size).observe(host);

  // İmleç eğimi ve sayfa kaydırması kartuşu döndürür
  const target = { x: 0, y: 0 }, cur = { x: 0, y: 0 };
  addEventListener('pointermove', (e) => { target.x = e.clientX / innerWidth - 0.5; target.y = e.clientY / innerHeight - 0.5; }, { passive: true });

  let t = 0, last = performance.now(), visible = true, raf = 0;
  const frame = (now) => {
    raf = 0;
    const dt = Math.min(0.05, (now - last) / 1000); last = now; t += dt;
    cur.x += (target.x - cur.x) * 0.06; cur.y += (target.y - cur.y) * 0.06;
    const sc = Math.min(1.5, scrollY / Math.max(1, innerHeight));
    cart.rotation.y = -0.45 + Math.sin(t * 0.6) * 0.25 + cur.x * 0.9 + sc * 2.4;
    cart.rotation.x = 0.12 + cur.y * 0.5 - sc * 0.4;
    cart.position.y = Math.sin(t * 1.3) * 0.15;
    for (const b of bits) {
      const u = b.userData; const a = u.a + t * u.v;
      b.position.set(Math.cos(a) * u.r, u.y + Math.sin(t + u.a) * 0.2, Math.sin(a) * u.r * 0.6);
      b.rotation.x += dt * 1.2; b.rotation.y += dt * 0.8;
    }
    renderer.render(scene, camera);
    if (visible && !still && !document.hidden) raf = requestAnimationFrame(frame);
  };
  const kick = () => { if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame); } };
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) kick(); }).observe(host);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && visible) kick(); });
  // Temayı değiştirince renkler yeniden okunur
  new MutationObserver(() => { const b = css('--brand', brand); body.color.set(b); kick(); }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  kick();
  host.classList.add('hazir');
}

if (host && webglOk()) {
  const go = () => { try { build(); } catch (err) { console.warn('3B sahne açılamadı', err); } };
  (document.fonts?.ready ?? Promise.resolve()).then(go);
}
