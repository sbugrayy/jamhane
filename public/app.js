// JAMHANE istemci betiği: aşamalı geliştirme — sayfalar bu betik olmadan da çalışır.
(() => {
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const store = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch {} } };

  // Tema değiştirici
  $$('[data-themetoggle]').forEach((b) => b.addEventListener('click', () => {
    const cur = document.documentElement.dataset.theme || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
    const next = cur === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    store.set('jh-theme', next);
  }));

  // Mobil menü
  $$('[data-navtoggle]').forEach((b) => b.addEventListener('click', () => {
    const nav = document.getElementById(b.getAttribute('aria-controls'));
    const open = nav.classList.toggle('open');
    b.setAttribute('aria-expanded', String(open));
  }));

  // Geri sayım (HUD)
  const cds = $$('[data-countdown]');
  const pad = (n) => String(n).padStart(2, '0');
  const tick = () => cds.forEach((el) => {
    const left = new Date(el.dataset.countdown) - Date.now();
    const out = el.querySelector('.cd-val');
    if (left <= 0) { out.textContent = 'SÜRE DOLDU'; return; }
    const d = Math.floor(left / 864e5), h = Math.floor(left / 36e5) % 24, m = Math.floor(left / 6e4) % 60, s = Math.floor(left / 1e3) % 60;
    out.textContent = (d ? d + 'g ' : '') + `${pad(h)}:${pad(m)}:${pad(s)}`;
    if (!still.matches) { out.classList.remove('tick'); void out.offsetWidth; out.classList.add('tick'); }
  });
  if (cds.length) { tick(); setInterval(tick, 1000); }

  // Sayfa geçişi: arada görünecek renk, ayrılan sayfanın marka rengi
  addEventListener('pageswap', () => {
    try { sessionStorage.setItem('jh-vt-renk', getComputedStyle(document.body).getPropertyValue('--brand').trim()); } catch {}
  });

  // Kritik işlem onayları
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-confirm]');
    if (b && !confirm(b.dataset.confirm)) e.preventDefault();
  });
  document.addEventListener('submit', (e) => {
    const btn = e.submitter;
    if (btn && btn.hasAttribute('data-progress')) { btn.disabled = true; btn.textContent = 'Yükleniyor…'; }
  });

  // Puan kaydırıcıları
  $$('input[type="range"][data-out]').forEach((r) => {
    const o = document.getElementById(r.dataset.out);
    r.addEventListener('input', () => { o.textContent = r.value; });
  });

  // Kriter ağırlıkları toplamı canlı
  $$('form[data-weights]').forEach((f) => {
    const out = f.querySelector('[data-weight-sum]');
    const upd = () => {
      const sum = $$('[data-weight]', f).reduce((a, i) => a + (Number(i.value) || 0), 0);
      out.textContent = sum;
      out.classList.toggle('bad', Math.abs(sum - 100) > 0.001);
    };
    f.addEventListener('input', upd); upd();
  });

  // Fakülteye göre bölüm listesi
  const fac = document.querySelector('[data-faculty]'), dep = document.querySelector('[data-department]');
  if (fac && dep) {
    const filter = () => {
      $$('option[data-fac]', dep).forEach((o) => { o.hidden = o.dataset.fac !== fac.value; });
      if (dep.selectedOptions[0]?.hidden) dep.value = '';
      dep.options[0].textContent = fac.value ? 'Bölüm seçin…' : 'Önce fakülte seçin…';
    };
    fac.addEventListener('change', filter); filter();
  }

  // Dosya boyutu ön kontrolü (sunucu yine doğrular)
  $$('input[type="file"][data-maxbytes]').forEach((i) => i.addEventListener('change', () => {
    const f = i.files[0];
    i.setCustomValidity(f && f.size > Number(i.dataset.maxbytes) ? 'Dosya 10 MB sınırını aşıyor.' : '');
    i.reportValidity();
  }));

  // QR yoklama ekranı: kod süresi dolmadan yenilenir
  const qr = document.querySelector('[data-qr-refresh]');
  if (qr) setTimeout(() => location.reload(), Number(qr.dataset.qrRefresh) * 1000);
  const wall = document.querySelector('[data-autorefresh]');
  if (wall) setTimeout(() => location.reload(), Number(wall.dataset.autorefresh) * 1000);

  $$('[data-back]').forEach((a) => a.addEventListener('click', (e) => { e.preventDefault(); history.back(); }));

  // ---------- Etkileşim animasyonları (hareket azaltma tercihinde kapalı) ----------
  const fine = matchMedia('(pointer: fine)');

  // Sayılar görününce sıfırdan sayarak yükselir (HUD kutuları)
  const nums = $$('.hud-serit b, .hud-row b').filter((b) => /^\d{1,6}$/.test(b.textContent.trim()));
  if (nums.length && !still.matches && 'IntersectionObserver' in window) {
    const run = (b) => {
      const to = Number(b.textContent.trim()), t0 = performance.now(), dur = 900 + Math.min(to, 400);
      const step = (t) => { const k = Math.min(1, (t - t0) / dur); b.textContent = String(Math.round(to * (1 - Math.pow(1 - k, 3)))); if (k < 1) requestAnimationFrame(step); };
      b.textContent = '0'; requestAnimationFrame(step);
    };
    const io = new IntersectionObserver((es) => es.forEach((en) => { if (en.isIntersecting) { io.unobserve(en.target); run(en.target); } }), { threshold: .6 });
    nums.forEach((b) => io.observe(b));
  }

  // Kartuşlar imleci izleyerek eğilir
  $$('.cart').forEach((c) => {
    c.addEventListener('pointermove', (e) => {
      if (still.matches || !fine.matches) return;
      const r = c.getBoundingClientRect(), x = (e.clientX - r.left) / r.width - .5, y = (e.clientY - r.top) / r.height - .5;
      c.style.setProperty('--ry', (x * 10).toFixed(2) + 'deg'); c.style.setProperty('--rx', (-y * 8).toFixed(2) + 'deg');
    });
    c.addEventListener('pointerleave', () => { c.style.removeProperty('--rx'); c.style.removeProperty('--ry'); });
  });

  // Butona basınca piksel parçacıkları saçılır
  document.addEventListener('pointerdown', (e) => {
    const b = e.target.closest('.btn:not([disabled])');
    if (!b || still.matches || !b.animate) return;
    const col = [getComputedStyle(b).backgroundColor, getComputedStyle(document.body).getPropertyValue('--accent').trim() || '#ffc21a', '#ffffff'];
    for (let i = 0; i < 10; i++) {
      const p = document.createElement('i');
      p.className = 'pixburst'; p.style.setProperty('--c', col[i % 3]);
      p.style.left = e.clientX - 3 + 'px'; p.style.top = e.clientY - 3 + 'px';
      document.body.appendChild(p);
      const a = (Math.PI * 2 * i) / 10 + Math.random() * .5, d = 26 + Math.random() * 34;
      p.animate([{ transform: 'translate(0,0) scale(1)', opacity: 1 }, { transform: `translate(${Math.cos(a) * d}px, ${Math.sin(a) * d + 18}px) scale(.3)`, opacity: 0 }],
        { duration: 520 + Math.random() * 200, easing: 'cubic-bezier(.2,.8,.3,1)' }).onfinish = () => p.remove();
    }
  });

  // Başarı ve bilgi mesajları birkaç saniye sonra kendiliğinden kapanır (üzerine gelince bekler, tıklayınca kapanır)
  $$('.flash-ok, .flash-info').forEach((f) => {
    const close = () => { f.classList.add('closing'); setTimeout(() => f.remove(), 320); };
    f.dataset.timer = ''; f.style.setProperty('--t', '6s');
    f.addEventListener('animationend', (e) => { if (e.pseudoElement === '::after') close(); });
    f.addEventListener('click', close);
  });
})();

/* ---------- Takım görev panosu: kartı sürükleyip başka sütuna bırak ----------
   Sürükle-bırak yalnızca bir kısayol: aynı form okla taşıma butonlarıyla JS olmadan da çalışır. */
(() => {
  const board = document.querySelector('[data-kanban]');
  if (!board) return;
  let kart = null;
  board.addEventListener('dragstart', (e) => {
    kart = e.target.closest?.('.kcard[draggable="true"]');
    if (!kart) return;
    kart.classList.add('surukleniyor');
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', kart.querySelector('b')?.textContent ?? '');
  });
  board.addEventListener('dragend', () => { kart?.classList.remove('surukleniyor'); board.querySelectorAll('.hedef').forEach((c) => c.classList.remove('hedef')); kart = null; });
  board.addEventListener('dragover', (e) => {
    const col = e.target.closest?.('.kcol');
    if (!kart || !col || col.contains(kart)) return;
    e.preventDefault();
    board.querySelectorAll('.hedef').forEach((c) => c !== col && c.classList.remove('hedef'));
    col.classList.add('hedef');
  });
  board.addEventListener('dragleave', (e) => { const col = e.target.closest?.('.kcol'); if (col && !col.contains(e.relatedTarget)) col.classList.remove('hedef'); });
  board.addEventListener('drop', (e) => {
    const col = e.target.closest?.('.kcol');
    const form = kart?.querySelector('form');
    if (!col || !form || col.contains(kart)) return;
    e.preventDefault();
    col.append(kart);
    const i = document.createElement('input');
    i.type = 'hidden'; i.name = 'status'; i.value = col.dataset.status;
    form.append(i);
    form.submit();
  });
})();

/* ---------- Dar ekranda panel sekmeleri: etkin sekmeyi görünür yap ---------- */
(() => {
  const cur = document.querySelector('.org-side nav a[aria-current="page"]');
  const row = cur?.closest('.org-nav');
  if (!row || row.scrollWidth <= row.clientWidth) return;
  row.scrollLeft = cur.offsetLeft - (row.clientWidth - cur.offsetWidth) / 2;
})();

/* ---------- Ana sayfa hareket paketleri: ilk etkileşimde ya da sayfa yüklendikten sonra ----------
   3B sahne ve GSAP ana iş parçacığını yorar; sayfa ilk çizilirken yüklenmezler.
   O zamana kadar HUD'da durağan piksel kartuş görünür. */
(() => {
  const host = document.querySelector('[data-fx-hareket]');
  if (!host) return;
  const evs = ['pointermove', 'pointerdown', 'keydown', 'wheel', 'touchstart', 'scroll'];
  let done = false;
  const add = (src) => { const s = document.createElement('script'); s.src = src; s.async = true; document.head.append(s); };
  const go = () => {
    if (done) return;
    done = true;
    evs.forEach((e) => removeEventListener(e, go));
    add(host.dataset.fxHareket);
    if (!navigator.connection?.saveData) add(host.dataset.fxSahne);
  };
  evs.forEach((e) => addEventListener(e, go, { passive: true }));
  const later = () => setTimeout(go, 2500);
  if (document.readyState === 'complete') later(); else addEventListener('load', later, { once: true });
})();
