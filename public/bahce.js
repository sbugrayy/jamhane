// JAMHANE bahçesi: sayfanın altında oyun oynayan voksel hayvanlar.
// Kütüphane yok: küçük bir voksel motoru (eğik izdüşüm + ressam algoritması) 2B canvas'a çizer.
// İki kedi yün yumağıyla oynar, köpek eski bir televizyonda pong oynar, tavşan zıplar, civciv dolaşır,
// kara kedi minderinde uyur. Hayvana tıklayınca zıplar ve konuşur. Ekran dışındayken ve sekme gizliyken durur.
(() => {
  const cv = document.querySelector('[data-bahce]');
  let booted = false;
  if (!cv || !cv.getContext) return;
  const x = cv.getContext('2d');
  const still = matchMedia('(prefers-reduced-motion: reduce)');

  /* ---------- Motor ---------- */
  const KX = 0.5, KY = 0.32, DEPTH = 10; // derinlik ekseni sağ-yukarı doğru izdüşer
  let S = 5, GW = 100, OY = 100, cssW = 0, cssH = 0;
  const P = (wx, wy, wz) => [(wx + wz * KX) * S, OY - (wy + wz * KY) * S];

  const tones = new Map();
  function tone(hex, k) {
    const key = hex + k;
    let v = tones.get(key);
    if (v) return v;
    const n = parseInt(hex.slice(1), 16);
    let r = n >> 16, g = (n >> 8) & 255, b = n & 255;
    if (k > 0) { r += (255 - r) * k; g += (255 - g) * k; b += (255 - b) * k; } else { r *= 1 + k; g *= 1 + k; b *= 1 + k; }
    v = `rgb(${r | 0},${g | 0},${b | 0})`;
    tones.set(key, v);
    return v;
  }

  // Voksel modeli: aynı hücreye yazılan son renk geçerli olur
  function V() {
    const m = new Map();
    return {
      m,
      put(px, py, pz, c) { m.set(px + ',' + py + ',' + pz, [px, py, pz, c]); },
      box(x0, y0, z0, w, h, d, c) {
        for (let i = x0; i < x0 + w; i++) for (let j = y0; j < y0 + h; j++) for (let k = z0; k < z0 + d; k++) this.put(i, j, k, typeof c === 'function' ? c(i, j, k) : c);
      },
      del(px, py, pz) { m.delete(px + ',' + py + ',' + pz); },
    };
  }

  let bb; // çizilen modelin ekran sınırları (tıklama için)
  function poly(col, pts) {
    x.fillStyle = col; x.strokeStyle = col;
    x.beginPath();
    for (let i = 0; i < 4; i++) {
      const [sx, sy] = P(pts[i][0], pts[i][1], pts[i][2]);
      if (i) x.lineTo(sx, sy); else x.moveTo(sx, sy);
      if (bb) { if (sx < bb.x0) bb.x0 = sx; if (sx > bb.x1) bb.x1 = sx; if (sy < bb.y0) bb.y0 = sy; if (sy > bb.y1) bb.y1 = sy; }
    }
    x.closePath(); x.fill(); x.stroke();
  }

  // Yalnızca görünen yüzler çizilir (ön, üst, sağ); komşusu dolu olan yüz atlanır.
  function drawModel(a, vox) {
    const list = [], has = new Set();
    for (const [vx, vy, vz, c] of vox.m.values()) {
      const mx = a.f > 0 ? vx : a.C - vx;
      list.push([mx, vy, vz, c]); has.add(mx + ',' + vy + ',' + vz);
    }
    list.sort((p, q) => q[2] - p[2] || p[1] - q[1] || p[0] - q[0]);
    const bx = a.ax, by = a.ay + a.jy, bz = a.az;
    bb = { x0: 1e9, y0: 1e9, x1: -1e9, y1: -1e9 };
    for (const [mx, vy, vz, c] of list) {
      const X = bx + mx, Y = by + vy, Z = bz + vz;
      if (!has.has(mx + ',' + vy + ',' + (vz - 1))) poly(tone(c, 0), [[X, Y, Z], [X + 1, Y, Z], [X + 1, Y + 1, Z], [X, Y + 1, Z]]);
      if (!has.has(mx + ',' + (vy + 1) + ',' + vz)) poly(tone(c, 0.22), [[X, Y + 1, Z], [X + 1, Y + 1, Z], [X + 1, Y + 1, Z + 1], [X, Y + 1, Z + 1]]);
      if (!has.has(mx + 1 + ',' + vy + ',' + vz)) poly(tone(c, -0.28), [[X + 1, Y, Z], [X + 1, Y, Z + 1], [X + 1, Y + 1, Z + 1], [X + 1, Y + 1, Z]]);
    }
    a.box = bb; bb = null;
  }

  /* ---------- Modeller (hepsi +x yönüne bakar; ayna ile ters döner) ---------- */
  const INK = '#1b1f3b', PINK = '#ff8fab', WHITE = '#fbfbff';

  // Kuyruk gibi zincirler: ardışık noktalar arasındaki boşluk doldurulur, sallanırken kopmaz
  function chain(v, pts, zs, col) {
    let [px, py] = pts[0].map(Math.round);
    pts.forEach(([fx, fy], i) => {
      const qx = Math.round(fx), qy = Math.round(fy), n = Math.max(Math.abs(qx - px), Math.abs(qy - py), 1);
      for (let k = 1; k <= n; k++) for (const z of zs) v.put(Math.round(px + (qx - px) * k / n), Math.round(py + (qy - py) * k / n), z, col(i));
      if (i === 0) for (const z of zs) v.put(qx, qy, z, col(0));
      px = qx; py = qy;
    });
  }

  function legs(v, spots, top, phase, col, foot) {
    for (const [lx, lz, pair] of spots) {
      const lift = phase == null ? 0 : (pair === (Math.sin(phase) > 0)) ? 1 : 0;
      for (let y = lift; y <= top; y++) v.put(lx, y, lz, y === lift && foot ? foot : col);
    }
  }

  // Mevsim kıyafeti: kış aylarında (veya kış etkinliği sayfasında) atkı, yaz aylarında güneş gözlüğü
  const month = new Date().getMonth();
  const outfit = month === 11 || month <= 1 || /kış/i.test(document.querySelector('h1')?.textContent || '') ? 'atki' : month >= 5 && month <= 7 ? 'gozluk' : '';
  const SCARF = ['#f0433a', '#ffffff'], SHADES = '#14162b';
  function scarf(v, x0, y, hang) {
    for (let z = -1; z <= 4; z++) for (let dx = 0; dx < 2; dx++) v.put(x0 + dx, y, z, SCARF[(z + dx + 2) % 2]);
    for (let i = 1; i <= 2; i++) v.put(hang, y - i, -1, SCARF[i % 2]); // sarkan uç
  }
  function shades(v, x, y) { for (let z = 0; z <= 3; z++) v.put(x, y, z, SHADES); v.put(x, y + 1, 0, SHADES); v.put(x, y + 1, 3, SHADES); }

  function catModel(o) {
    const v = V(), { fur, stripe, belly } = o;
    v.box(0, 3, 0, 8, 4, 4, (bx, by) => (by === 3 ? belly : stripe && bx % 3 === 1 && by >= 5 ? stripe : fur));
    v.box(6, 5, 0, 4, 4, 4, fur);
    if (stripe) { v.put(7, 8, 1, stripe); v.put(7, 8, 2, stripe); }
    v.put(8, 9, 0, fur); v.put(8, 9, 3, fur); v.put(7, 9, 0, fur); v.put(7, 9, 3, fur);
    v.put(9, 7, 0, INK); v.put(9, 7, 3, INK); // gözler (yan ve ön yüzde görünür)
    v.put(9, 6, 1, PINK); v.put(9, 6, 2, PINK);
    v.put(9, 5, 1, WHITE); v.put(9, 5, 2, WHITE);
    legs(v, [[6, 0, true], [6, 3, false], [1, 0, false], [1, 3, true]], 2, o.walk, fur, o.socks ? WHITE : null);
    if (o.paw) { // ön pati ileri uzanır
      for (let y = 0; y <= 2; y++) v.del(6, y, 0);
      v.put(7, 2, 0, fur); v.put(8, 2, 0, fur); v.put(9, 2, 0, WHITE); v.put(10, 2, 0, WHITE);
    }
    if (outfit === 'atki') scarf(v, 6, 5, 6); else if (outfit === 'gozluk') shades(v, 10, 7);
    const tail = [];
    for (let i = 0; i < 5; i++) tail.push([-1 - i * 0.35 + Math.sin(o.tail + i * 0.8) * i * 0.45, 5 + i]);
    chain(v, tail, [1], (i) => (i === 4 && stripe ? stripe : fur));
    return v;
  }

  function dogModel(o) {
    const v = V(), fur = '#d9a441', dark = '#8a5a2b', cream = '#fff3e0', hb = o.bob ? 1 : 0;
    v.box(0, 4, 0, 10, 4, 4, (bx, by) => (by === 4 && bx >= 5 ? cream : fur));
    v.box(8, 7 + hb, 0, 4, 4, 4, fur);
    v.box(12, 7 + hb, 1, 2, 2, 2, cream);
    v.put(13, 8 + hb, 1, INK); v.put(13, 8 + hb, 2, INK);
    v.put(11, 9 + hb, 0, INK); v.put(11, 9 + hb, 3, INK);
    for (let y = 7; y <= 10; y++) { v.put(9, y + hb, -1, dark); v.put(9, y + hb, 4, dark); } // sarkık kulaklar
    if (o.pant) v.put(12, 6 + hb, 1, '#ff7a9a');
    legs(v, [[8, 0, true], [8, 3, false], [1, 0, false], [1, 3, true]], 3, o.walk, fur, cream);
    if (o.mash) { v.del(8, 0, 0); } // pati kumandaya basıyor
    if (outfit === 'atki') scarf(v, 8, 7 + hb, 8); else if (outfit === 'gozluk') shades(v, 12, 9 + hb);
    const tail = [];
    for (let i = 0; i < 4; i++) tail.push([-1 - i * 0.3 + Math.sin(o.tail) * i * 0.7, 8 + i]);
    chain(v, tail, [1, 2], (i) => (i === 3 ? cream : fur));
    return v;
  }

  function bunnyModel(o) {
    const v = V(), w = '#eceaf6';
    v.box(0, 0, 0, 5, 4, 3, w);
    v.box(4, 2, 0, 3, 3, 3, w);
    const tw = o.twitch ? 1 : 0;
    for (let y = 5; y <= 8; y++) { v.put(5 + (y === 8 ? tw : 0), y, 0, y === 6 || y === 7 ? '#ffb3c6' : w); v.put(5, y, 2, w); }
    v.put(6, 3, 0, INK); v.put(7, 3, 1, PINK);
    v.put(-1, 2, 1, WHITE);
    return v;
  }

  function chickModel(o) {
    const v = V(), y = '#ffd23f';
    v.box(0, 1, 0, 4, 3, 3, y);
    v.put(1, 2, 0, '#f2b705'); v.put(2, 2, 0, '#f2b705');
    const hx = o.peck ? 3 : 2, hy = o.peck ? 2 : 4;
    v.box(hx, hy, 0, 3, 3, 3, y);
    v.put(hx + 2, hy + 2, 0, INK); v.put(hx + 3, hy + 1, 1, '#ff8c1a');
    v.put(1 + (o.step ? 1 : 0), 0, 1, '#ff8c1a'); v.put(3 - (o.step ? 1 : 0), 0, 1, '#ff8c1a');
    return v;
  }

  function sleeperModel(o) {
    const v = V(), fur = '#2b2d42';
    v.box(0, 0, 0, 7, 3, 4, fur);
    if (o.breath) for (let i = 1; i <= 4; i++) { v.put(i, 3, 1, fur); v.put(i, 3, 2, fur); }
    v.box(6, 0, 0, 3, 3, 4, fur);
    v.put(8, 1, 1, '#8d99ae'); v.put(8, 1, 2, '#8d99ae'); // kapalı gözler
    v.put(7, 3, 0, fur); v.put(7, 3, 3, fur);
    for (let i = 0; i <= 6; i++) v.put(i, 0, -1, fur); // kuyruk öne sarılı
    return v;
  }

  const cushionModel = () => { const v = V(); v.box(0, 0, 0, 11, 2, 6, '#6c3cf0'); v.put(0, 2, 0, '#ffc21a'); v.put(10, 2, 0, '#ffc21a'); return v; };

  function yarnModel(spin) {
    const v = V();
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) for (let k = 0; k < 3; k++) {
      if (i !== 1 && j !== 1 && k !== 1) continue; // köşesiz küre
      v.put(i, j, k, (i + j + k + spin) % 3 === 0 ? '#ff9aa8' : '#f0433a');
    }
    return v;
  }

  const tvVox = (() => {
    const v = V();
    v.box(0, 0, 0, 11, 9, 6, '#8a5a2b');
    for (let i = 1; i <= 7; i++) for (let j = 1; j <= 7; j++) v.put(i, j, 0, '#0d1b2a');
    v.put(9, 7, 0, '#ffc21a'); v.put(9, 5, 0, '#e9ebff'); v.put(9, 2, 0, '#5a3b1f'); v.put(9, 3, 0, '#5a3b1f');
    for (let i = 0; i < 3; i++) { v.put(4 - i, 9 + i, 3, '#9aa0cc'); v.put(6 + i, 9 + i, 3, '#9aa0cc'); }
    return v;
  })();
  const padVox = (() => {
    const v = V();
    v.box(0, 0, 0, 5, 1, 3, '#3a4178');
    v.put(0, 1, 1, '#9aa0cc'); v.put(4, 1, 0, '#f0433a'); v.put(4, 1, 2, '#ffc21a');
    return v;
  })();
  function flowerModel(c, h) {
    const v = V();
    for (let y = 0; y < h; y++) v.put(0, y, 0, '#2e8a45');
    v.put(0, h, 0, c); v.put(-1, h, 0, c); v.put(1, h, 0, c); v.put(0, h + 1, 0, c); v.put(0, h, 0, '#ffe066');
    return v;
  }

  /* ---------- Sahne ---------- */
  const A = (o) => Object.assign({ ax: 0, ay: 0, az: 3, f: 1, C: 6, jy: 0, jv: 0, say: '', st: 0, box: null, on: true }, o);
  const catA = A({ C: 6, f: 1, voice: 'MİYAV!', fur: '#f4a259', stripe: '#c46a26', belly: '#ffe8cc', socks: true });
  const catB = A({ C: 6, f: -1, voice: 'MİYAV!', fur: '#a5a9c4', stripe: '#6b7096', belly: WHITE, socks: false });
  const yarn = A({ C: 2, az: 4, voice: '' });
  const dog = A({ C: 10, az: 3, voice: 'HAV!' });
  const tv = A({ C: 10, az: 3, voice: '' });
  const pad = A({ C: 4, az: 0, voice: '' });
  const bunny = A({ C: 3, az: 5, voice: '?!', dir: 1, hop: 0, lo: 4, hi: 30 });
  const chick = A({ C: 3, az: 1, voice: 'CİK!', dir: 1, lo: 0, hi: 0, pk: 0 });
  const cushion = A({ C: 10, az: 4, sz: 6, voice: '' }); // minder kediden önce çizilir
  const sleeper = A({ C: 6, az: 5, ay: 2, voice: 'MRR?' });
  let flowers = [];
  const talkers = [catA, catB, dog, bunny, chick, sleeper];
  const pong = { bx: 0.5, by: 0.5, vx: 0.55, vy: 0.38, l: 0.5, r: 0.5 };

  function seeded(n) { let s = n; return () => ((s = (s * 16807) % 2147483647) / 2147483647); }

  function layout() {
    cssW = cv.parentElement.clientWidth;
    S = Math.max(3, Math.min(7, cssW / 105)); // dar ekranda da sahne ~105 voksel genişlikte kalır
    GW = cssW / S;
    cssH = Math.round(S * 27);
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = Math.round(cssW * dpr); cv.height = Math.round(cssH * dpr);
    cv.style.height = cssH + 'px';
    x.setTransform(dpr, 0, 0, dpr, 0, 0);
    x.lineWidth = 0.8; x.lineJoin = 'round';
    OY = cssH - 3 * S - 1;

    // Gruplar ekrana eşit aralıklarla yayılır; dar ekranda tavşan ve uyuyan kedi çıkar
    bunny.on = GW >= 168; sleeper.on = cushion.on = GW >= 150;
    const fixed = (bunny.on ? 26 : 0) + 49 + 35 + (sleeper.on ? 13 : 0), groups = 3 + (bunny.on ? 1 : 0) + (sleeper.on ? 1 : 0);
    const g = Math.max(3, Math.min(28, (GW - fixed - 16) / (groups + 1)));
    let cur = g;
    if (bunny.on) { bunny.lo = cur; bunny.hi = cur + 19; if (bunny.ax < bunny.lo || bunny.ax > bunny.hi) bunny.ax = cur + 2; cur += 26 + g; }
    catA.ax = cur + 3; catB.ax = catA.ax + 36; cur = catB.ax + 9 + g;
    dog.ax = cur + 3; pad.ax = dog.ax + 10; tv.ax = dog.ax + 20; cur = tv.ax + 11 + g;
    cushion.ax = Math.max(cur + 12, GW - g - 11); sleeper.ax = cushion.ax + 1;
    chick.lo = cur; chick.hi = (sleeper.on ? cushion.ax - g : GW - g) - 6;
    chick.on = chick.hi - chick.lo > 10;
    if (chick.on && (chick.ax < chick.lo || chick.ax > chick.hi)) chick.ax = chick.lo + 2;

    // arka sırada çiçekler (her genişlikte aynı yerde: tohumlu)
    const r = seeded(7);
    flowers = [];
    for (let fx = 3; fx < GW - 2; fx += 9 + r() * 14) {
      const fl = A({ C: 0, ax: Math.round(fx), az: 8, voice: '' });
      fl.vox = flowerModel(['#ff7ab6', '#ffffff', '#2a9df4', '#ffc21a'][(r() * 4) | 0], 1 + ((r() * 2) | 0));
      flowers.push(fl);
    }
  }

  /* ---------- Ortam: gece, teslim paniği, kutlama ---------- */
  const root = document.documentElement;
  const darkMq = matchMedia('(prefers-color-scheme: dark)');
  const isNight = () => root.dataset.theme === 'dark' || (root.dataset.theme !== 'light' && darkMq.matches);
  // Sayfadaki bir geri sayım bir saatten az gösteriyorsa hayvanlar telaşlanır
  const deadlines = [...document.querySelectorAll('[data-countdown]')].map((el) => Date.parse(el.dataset.countdown)).filter((n) => n > 0);
  const panicNow = () => deadlines.some((d) => d - Date.now() > 0 && d - Date.now() < 3600e3);
  let panic = panicNow(), panicT = 0;
  const PANIC_LINES = ['ACELE!', 'SÜRE!', 'BUILD AL!', 'COMMIT!', 'YETİŞ!'];
  const stars = [];
  { const r = seeded(31); for (let i = 0; i < 40; i++) stars.push([r(), r() * 0.55, r() * 6.28]); }

  /* ---------- Davranışlar ---------- */
  let t = 0;
  const pose = {};
  function update(dt) {
    if (panic) dt *= 1.9;
    t += dt;
    if (panic && (panicT -= dt) <= 0) {
      panicT = 1.6 + Math.random() * 1.6;
      const who = talkers.filter((a) => a.on !== false && a !== sleeper);
      const a = who[(Math.random() * who.length) | 0];
      if (a) talk(a, PANIC_LINES[(Math.random() * PANIC_LINES.length) | 0]);
    }
    // Kediler ve yumak: yumak iki kedi arasında gidip gelir, karşılayan kedi patiyle vurur
    const T = 1.6, legN = Math.floor(t / T), u = (t / T) % 1;
    const from = catA.ax + 11, to = catB.ax - 7;
    const goRight = legN % 2 === 0;
    const a0 = goRight ? from : to, a1 = goRight ? to : from;
    yarn.ax = a0 + (a1 - a0) * (1 - (1 - u) * (1 - u));
    yarn.spin = ((Math.floor(yarn.ax) % 3) + 3) % 3;
    const hitter = goRight ? catA : catB, recv = goRight ? catB : catA;
    pose.pawA = (hitter === catA && u < 0.18) || (recv === catA && u > 0.9);
    pose.pawB = (hitter === catB && u < 0.18) || (recv === catB && u > 0.9);
    pose.tailA = t * (recv === catA ? 9 : 3); pose.tailB = t * (recv === catB ? 9 : 3) + 1;

    // Köpek: kumandaya basar, kuyruk sallar; pong'da sol raket köpeğin
    pose.mash = Math.floor(t / 0.16) % 2 === 0;
    pose.dogTail = t * 14;
    pong.bx += pong.vx * dt; pong.by += pong.vy * dt;
    if (pong.by < 0.1 || pong.by > 0.9) { pong.vy *= -1; pong.by = Math.max(0.1, Math.min(0.9, pong.by)); }
    pong.l += Math.max(-0.7 * dt, Math.min(0.7 * dt, pong.by - pong.l));
    pong.r += Math.max(-0.42 * dt, Math.min(0.42 * dt, pong.by - pong.r));
    if (pong.bx < 0.1) {
      if (Math.abs(pong.by - pong.l) < 0.2) { pong.vx = Math.abs(pong.vx); pose.bob = 0.25; } else { pong.bx = 0.5; pong.by = 0.5; }
    }
    if (pong.bx > 0.9) {
      if (Math.abs(pong.by - pong.r) < 0.16) pong.vx = -Math.abs(pong.vx);
      else { pong.bx = 0.5; pong.by = 0.5; talk(dog, 'HAV!'); }
    }
    if (pose.bob > 0) pose.bob -= dt;

    // Tavşan: kısa sıçramalar, sınırda geri döner, arada kulak oynatır
    if (bunny.on) {
      bunny.hop += dt;
      const ph = bunny.hop % 1.3;
      if (ph < 0.42) { bunny.ay = Math.sin((ph / 0.42) * Math.PI) * 3.5; bunny.ax += bunny.dir * dt * 13; }
      else bunny.ay = 0;
      if (bunny.ax > bunny.hi) { bunny.dir = -1; bunny.f = -1; }
      if (bunny.ax < bunny.lo) { bunny.dir = 1; bunny.f = 1; }
      pose.twitch = Math.floor(t * 3) % 7 === 0;
    }

    // Civciv: yürür, arada yem gagalar
    if (chick.on) {
      if (chick.pk > 0) chick.pk -= dt;
      else {
        chick.ax += chick.dir * dt * 5;
        if (chick.ax > chick.hi) { chick.dir = -1; chick.f = -1; }
        if (chick.ax < chick.lo) { chick.dir = 1; chick.f = 1; }
        if (Math.random() < dt * 0.35) chick.pk = 1.1;
      }
    }

    // Konuşma balonları ve tıklama zıplamaları
    for (const a of talkers) {
      if (a.st > 0) a.st -= dt;
      if (a.jy > 0 || a.jv > 0) { a.jv -= 70 * dt; a.jy += a.jv * dt; if (a.jy <= 0) { a.jy = 0; a.jv = 0; } }
    }
  }
  function talk(a, text) { a.say = text || a.voice; a.st = 1.4; if (a.jy === 0) a.jv = 16; }

  /* ---------- Çizim ---------- */
  function ground() {
    const x0 = -DEPTH * KX - 2, x1 = GW + 2;
    // çim üst yüzey, voksel şeritler halinde
    for (let gx = Math.floor(x0); gx < x1; gx += 2) {
      poly((gx >> 1) % 2 ? '#43b05c' : '#3da354', [[gx, 0, 0], [gx + 2, 0, 0], [gx + 2, 0, DEPTH], [gx, 0, DEPTH]]);
    }
    // ön kesit: çim kenarı + toprak
    poly('#2e8a45', [[x0, -1, 0], [x1, -1, 0], [x1, 0, 0], [x0, 0, 0]]);
    poly('#7a4f2a', [[x0, -3, 0], [x1, -3, 0], [x1, -1, 0], [x0, -1, 0]]);
    x.fillStyle = 'rgba(0,0,0,.12)';
    for (let gx = 0; gx < x1; gx += 7) { const [sx, sy] = P(gx, -2, 0); x.fillRect(sx, sy, S, S * 0.6); }
  }
  function shadow(a, w, d) {
    const [sx, sy] = P(a.ax + (a.f > 0 ? w / 2 : a.C - w / 2), 0, a.az + d / 2);
    const k = 1 / (1 + (a.ay + a.jy) * 0.15);
    x.fillStyle = 'rgba(10,20,10,.25)';
    x.beginPath(); x.ellipse(sx, sy, w * S * 0.55 * k, d * S * 0.22 * k, 0, 0, 7); x.fill();
  }
  function thread() {
    // yumaktan çözülen ip zeminde kedinin patisine kadar uzanır
    const [ax0, ay0] = P(yarn.ax + 1.5, 0.3, yarn.az + 1);
    const [bx0, by0] = P(catA.ax + 8, 0.2, catA.az + 1);
    x.strokeStyle = '#f0433a'; x.lineWidth = Math.max(1, S * 0.3);
    x.beginPath(); x.moveTo(ax0, ay0);
    x.bezierCurveTo((ax0 * 2 + bx0) / 3, ay0 + S * 1.2, (ax0 + bx0 * 2) / 3, by0 - S * 0.8, bx0, by0);
    x.stroke(); x.lineWidth = 0.8;
  }
  function cord() {
    const [ax0, ay0] = P(pad.ax + 5, 0.3, pad.az + 1);
    const [bx0, by0] = P(tv.ax, 0.6, tv.az + 2);
    x.strokeStyle = '#2b2f55'; x.lineWidth = Math.max(1, S * 0.25);
    x.beginPath(); x.moveTo(ax0, ay0); x.quadraticCurveTo((ax0 + bx0) / 2, Math.max(ay0, by0) + S, bx0, by0); x.stroke(); x.lineWidth = 0.8;
  }
  function pongScreen() {
    const [sx0, sy0] = P(tv.ax + 1, 8, tv.az), [sx1, sy1] = P(tv.ax + 8, 1, tv.az);
    const w = sx1 - sx0, h = sy1 - sy0, px = Math.max(1, S * 0.6);
    x.fillStyle = '#7cffb2';
    for (let i = 0; i < 6; i++) x.fillRect(sx0 + w / 2 - px / 4, sy0 + (i + 0.3) * h / 6, px / 2, h / 12);
    x.fillRect(sx0 + w * 0.06, sy0 + h * pong.l - h * 0.16, px, h * 0.32);
    x.fillRect(sx1 - w * 0.06 - px, sy0 + h * pong.r - h * 0.14, px, h * 0.28);
    x.fillRect(sx0 + w * pong.bx - px / 2, sy0 + h * pong.by - px / 2, px, px);
    x.fillStyle = 'rgba(124,255,178,.08)'; x.fillRect(sx0, sy0, w, h);
  }
  function zzz() {
    const [sx, sy] = P(sleeper.ax + 8, sleeper.ay + 5, sleeper.az);
    x.fillStyle = '#9aa0cc'; x.font = `${Math.round(S * 2)}px Silkscreen, monospace`;
    for (let i = 0; i < 3; i++) {
      const p = (t * 0.5 + i / 3) % 1;
      x.globalAlpha = 1 - p; x.fillText('Z', sx + p * S * 4 + i * S, sy - p * S * 7);
    }
    x.globalAlpha = 1;
  }
  function bubble(a) {
    if (!(a.st > 0) || !a.box) return;
    const fs = Math.max(9, Math.round(S * 2.1));
    x.font = `${fs}px Silkscreen, monospace`;
    const tw = x.measureText(a.say).width, pw = tw + fs, ph = fs * 1.7;
    const cx = Math.max(pw / 2 + 2, Math.min(cssW - pw / 2 - 2, (a.box.x0 + a.box.x1) / 2));
    const top = Math.max(2, a.box.y0 - ph - S * 1.5);
    x.globalAlpha = Math.min(1, a.st * 3);
    x.fillStyle = WHITE; x.strokeStyle = INK; x.lineWidth = 2;
    x.beginPath(); if (x.roundRect) x.roundRect(cx - pw / 2, top, pw, ph, 6); else x.rect(cx - pw / 2, top, pw, ph); x.fill(); x.stroke();
    x.beginPath(); x.moveTo(cx - 4, top + ph); x.lineTo(cx, top + ph + 6); x.lineTo(cx + 4, top + ph); x.fill();
    x.fillStyle = INK; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillText(a.say, cx, top + ph / 2 + 1);
    x.textAlign = 'start'; x.textBaseline = 'alphabetic'; x.lineWidth = 0.8; x.globalAlpha = 1;
  }

  function sky() {
    // gece: ay, yıldızlar; zemin ve hayvanlar sonra hafifçe karartılır
    for (const [sx, sy, ph] of stars) {
      x.globalAlpha = 0.35 + 0.35 * Math.sin(t * 2 + ph);
      x.fillStyle = '#fff6c8'; x.fillRect(Math.round(sx * cssW), Math.round(sy * cssH), Math.max(1.5, S * 0.35), Math.max(1.5, S * 0.35));
    }
    x.globalAlpha = 1;
    const mx = cssW - S * 12, my = S * 5, mr = S * 3;
    x.fillStyle = 'rgba(255,246,200,.18)'; x.beginPath(); x.arc(mx, my, mr * 1.9, 0, 7); x.fill();
    x.fillStyle = '#fff6c8'; x.beginPath(); x.arc(mx, my, mr, 0, 7); x.fill();
    x.fillStyle = 'rgba(20,22,43,.9)'; x.beginPath(); x.arc(mx + mr * 0.45, my - mr * 0.25, mr * 0.85, 0, 7); x.fill();
  }
  function fireflies() {
    for (let i = 0; i < 9; i++) {
      const fx = ((i * 0.113 + Math.sin(t * 0.3 + i) * 0.04 + 0.03) % 1) * cssW, fy = cssH * (0.35 + 0.25 * Math.sin(t * 0.7 + i * 1.7));
      const on = 0.5 + 0.5 * Math.sin(t * 3 + i * 2.1);
      x.fillStyle = `rgba(214,255,120,${0.15 * on})`; x.beginPath(); x.arc(fx, fy, S * 1.6, 0, 7); x.fill();
      x.fillStyle = `rgba(234,255,170,${0.4 + 0.6 * on})`; x.fillRect(fx - S * 0.3, fy - S * 0.3, S * 0.6, S * 0.6);
    }
  }

  function render() {
    if (!booted) return;
    x.clearRect(0, 0, cssW, cssH);
    const night = isNight();
    if (night) sky();
    ground();
    const items = [];
    for (const fl of flowers) items.push([fl, () => fl.vox]);
    items.push([catA, () => catModel({ ...catA, paw: pose.pawA, tail: pose.tailA })]);
    items.push([catB, () => catModel({ ...catB, paw: pose.pawB, tail: pose.tailB })]);
    items.push([yarn, () => yarnModel(yarn.spin || 0)]);
    items.push([dog, () => dogModel({ tail: pose.dogTail, mash: pose.mash, bob: pose.bob > 0 || dog.st > 0, pant: dog.st > 0 || Math.floor(t / 2) % 3 === 0 })]);
    items.push([pad, () => padVox]);
    items.push([tv, () => tvVox]);
    if (bunny.on) items.push([bunny, () => bunnyModel({ twitch: pose.twitch })]);
    if (chick.on) items.push([chick, () => chickModel({ peck: chick.pk > 0 && Math.floor(chick.pk * 6) % 2 === 0, step: chick.pk <= 0 && Math.floor(t * 8) % 2 === 0 })]);
    if (sleeper.on) { items.push([cushion, () => cushionModel()]); items.push([sleeper, () => sleeperModel({ breath: Math.sin(t * 2) > 0 })]); }
    // gölgeler, ip ve kablo zemine; modeller uzaktan yakına
    shadow(catA, 8, 4); shadow(catB, 8, 4); shadow(dog, 10, 4); shadow(yarn, 3, 3);
    if (bunny.on) shadow(bunny, 5, 3);
    if (chick.on) shadow(chick, 4, 3);
    thread(); cord();
    items.sort((p, q) => (q[0].sz ?? q[0].az) - (p[0].sz ?? p[0].az));
    for (const [a, build] of items) {
      drawModel(a, build());
      if (a === tv) pongScreen();
    }
    if (sleeper.on && !(sleeper.st > 0)) zzz();
    if (night) { x.fillStyle = 'rgba(12,16,48,.28)'; x.fillRect(0, S * 8, cssW, cssH); fireflies(); }
    for (const a of talkers) if (a.on !== false) bubble(a);
  }

  /* ---------- Döngü ---------- */
  let raf = 0, last = 0, visible = false;
  function frame(now) {
    raf = 0;
    if (!visible || document.hidden) return;
    const dt = Math.min(0.1, (now - last) / 1000 || 0);
    if (now - last >= 33) { last = now; update(dt); render(); } // voksel estetiğine uygun ~30 fps
    raf = requestAnimationFrame(frame);
  }
  function play() { if (booted && !raf && !still.matches) { last = performance.now(); raf = requestAnimationFrame(frame); } }
  function once() { update(0); render(); }

  // Bahçe sayfanın en altında: modeller ancak tuval görünüme yaklaşınca kurulup çizilir,
  // böylece sayfa ilk yüklenirken ana iş parçacığı meşgul edilmez.
  function boot() {
    booted = true;
    layout();
    update(0.8); render();
    new ResizeObserver(() => { const w = cv.parentElement.clientWidth; if (w && w !== cssW) { layout(); render(); } }).observe(cv.parentElement);
  }
  new IntersectionObserver((es) => {
    visible = es[0].isIntersecting;
    if (!visible) return;
    if (!booted) boot();
    play();
  }, { rootMargin: '200px' }).observe(cv);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) play(); });
  still.addEventListener?.('change', () => (still.matches ? once() : play()));
  document.fonts?.ready.then(() => render());

  // Tema değişince (gece/gündüz) hemen yeniden çiz; geri sayım bir saatin altına inince paniğe geç
  new MutationObserver(() => render()).observe(root, { attributes: true, attributeFilter: ['data-theme'] });
  darkMq.addEventListener?.('change', () => render());
  if (deadlines.length) setInterval(() => { panic = panicNow(); }, 5000);

  // Sonuç sayfalarında (sıralama listesi varsa) bir kez kutlama: hayvanlar zıplar, ekrana piksel konfeti yağar
  if (document.querySelector('.ranklist li, .podium li') && !still.matches) {
    setTimeout(() => talkers.filter((a) => a.on !== false && a !== sleeper).forEach((a, i) => setTimeout(() => talk(a, 'YAŞASIN!'), i * 140)), 600);
    confetti();
  }
  function confetti() {
    const c = document.createElement('canvas');
    c.setAttribute('aria-hidden', 'true');
    c.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:50';
    document.body.appendChild(c);
    const g = c.getContext('2d'), dpr = Math.min(2, devicePixelRatio || 1);
    const W = (c.width = innerWidth * dpr), H = (c.height = innerHeight * dpr);
    const cols = ['#ffc21a', '#6c3cf0', '#19b37a', '#f0433a', '#2a9df4', '#ff7ab6'];
    const ps = Array.from({ length: 140 }, () => ({ x: Math.random() * W, y: -Math.random() * H * 0.6, vx: (Math.random() - 0.5) * 2 * dpr, vy: (2 + Math.random() * 3) * dpr,
      s: (5 + Math.random() * 5) * dpr, r: Math.random() * 6, vr: (Math.random() - 0.5) * 0.3, c: cols[(Math.random() * cols.length) | 0] }));
    const t0 = performance.now();
    (function step(now) {
      const age = now - t0;
      g.clearRect(0, 0, W, H);
      g.globalAlpha = Math.max(0, Math.min(1, (4200 - age) / 800));
      for (const p of ps) {
        p.x += p.vx + Math.sin((p.y + p.r * 40) / (60 * dpr)) * 0.8 * dpr; p.y += p.vy; p.r += p.vr;
        g.save(); g.translate(p.x, p.y); g.rotate(p.r); g.fillStyle = p.c; g.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2); g.restore();
      }
      if (age < 4200) requestAnimationFrame(step); else c.remove();
    })(t0);
  }

  // Tıklayınca hayvan zıplar ve konuşur
  const hit = (e) => {
    const r = cv.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top;
    return talkers.find((a) => a.on !== false && a.box && mx >= a.box.x0 - 4 && mx <= a.box.x1 + 4 && my >= a.box.y0 - 4 && my <= a.box.y1 + 4);
  };
  cv.addEventListener('pointermove', (e) => cv.classList.toggle('hot', !!hit(e)));
  cv.addEventListener('pointerleave', () => cv.classList.remove('hot'));
  cv.addEventListener('click', (e) => {
    const a = hit(e);
    if (!a) return;
    talk(a);
    if (still.matches) { a.jv = 0; render(); }
  });
})();
