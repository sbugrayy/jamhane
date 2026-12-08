// JAMHANE oyun kabini: iframe'i isteğe bağlı yükler, duraklatma/tam ekran/sinema modu ve skor göstergesini yönetir.
// Oyun ayrı origin'de ve sandbox'lı (opak origin) çalıştığı için yalnızca postMessage ile konuşulur;
// gelen mesajlar kaynağı bu iframe olduğunda ve beklenen biçimdeyse kabul edilir.
(() => {
  const cab = document.querySelector('[data-player]');
  if (!cab) return;
  const $ = (s) => cab.querySelector(s);
  const frame = $('[data-frame]'), attract = $('[data-attract]'), loading = $('[data-loading]');
  const paused = $('[data-paused]'), over = $('[data-over]');
  const btn = { pause: $('[data-pause]'), restart: $('[data-restart]'), crt: $('[data-crt]'), theater: $('[data-theater]'), fs: $('[data-fullscreen]') };
  const out = { score: $('[data-score]'), best: $('[data-best]'), time: $('[data-time]'), state: $('[data-state]'), overScore: $('[data-overscore]') };
  const store = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch {} } };
  const bestKey = 'jh-best-' + cab.dataset.game;
  let mode = 'idle', started = 0, elapsed = 0, timer = 0, overTimer = 0;

  const setMode = (m, label) => { mode = m; cab.dataset.mode = m; out.state.textContent = label; };
  const pad = (n) => String(n).padStart(2, '0');
  const showTime = () => {
    const s = Math.floor((elapsed + (mode === 'playing' ? Date.now() - started : 0)) / 1000);
    out.time.textContent = `${pad(Math.floor(s / 60))}:${pad(s % 60)}`;
  };
  const clock = (on) => {
    if (on) { started = Date.now(); clearInterval(timer); timer = setInterval(showTime, 500); }
    else { elapsed += Date.now() - started; clearInterval(timer); showTime(); }
  };
  out.best.textContent = store.get(bestKey) || '0';

  const send = (type) => { try { frame.contentWindow && frame.contentWindow.postMessage({ type }, '*'); } catch {} };

  function start() {
    if (mode !== 'idle') return;
    attract.hidden = true; loading.hidden = false; setMode('loading', 'Yükleniyor');
    frame.src = cab.dataset.src;
  }
  frame.addEventListener('load', () => {
    if (!frame.src) return;
    loading.hidden = true; frame.hidden = false;
    elapsed = 0; setMode('playing', 'Oynanıyor'); clock(true);
    btn.pause.disabled = false; btn.restart.disabled = false;
    out.score.textContent = '0';
    frame.focus();
  });
  function pause() {
    if (mode !== 'playing') return;
    send('jamhane:pause'); clock(false); setMode('paused', 'Duraklatıldı');
    paused.hidden = false; btn.pause.querySelector('span').textContent = 'Devam et';
    paused.querySelector('[data-resume]').focus();
  }
  function resume() {
    if (mode !== 'paused') return;
    send('jamhane:resume'); paused.hidden = true; setMode('playing', 'Oynanıyor'); clock(true);
    btn.pause.querySelector('span').textContent = 'Duraklat';
    frame.focus();
  }
  function restart() {
    if (mode === 'idle' || mode === 'loading') return;
    paused.hidden = true; over.hidden = true; frame.hidden = true; loading.hidden = false;
    btn.pause.querySelector('span').textContent = 'Duraklat';
    clearInterval(timer); setMode('loading', 'Yükleniyor');
    frame.src = cab.dataset.src; // aynı adresi yeniden yüklemek oyunu sıfırlar
  }

  $('[data-start]').addEventListener('click', start);
  $('[data-resume]').addEventListener('click', resume);
  btn.pause.addEventListener('click', () => (mode === 'paused' ? resume() : pause()));
  btn.restart.addEventListener('click', restart);

  // CRT efekti tercihi hatırlanır
  const crt = (on) => { cab.classList.toggle('no-crt', !on); btn.crt.setAttribute('aria-pressed', String(on)); store.set('jh-crt', on ? '1' : '0'); };
  crt(store.get('jh-crt') !== '0');
  btn.crt.addEventListener('click', () => crt(cab.classList.contains('no-crt')));

  // Sinema modu
  const theater = (on) => {
    document.body.classList.toggle('theater', on); btn.theater.setAttribute('aria-pressed', String(on));
    btn.theater.querySelector('span').textContent = on ? 'Sinemadan çık' : 'Sinema modu';
  };
  btn.theater.addEventListener('click', () => theater(!document.body.classList.contains('theater')));

  // Tam ekran (kabinin tamamı: oyun + kontroller birlikte)
  if (!document.fullscreenEnabled) btn.fs.hidden = true;
  btn.fs.addEventListener('click', () => {
    if (document.fullscreenElement) document.exitFullscreen();
    else cab.requestFullscreen().then(() => { if (mode === 'idle') start(); else frame.focus(); }).catch(() => {});
  });
  document.addEventListener('fullscreenchange', () => {
    const on = document.fullscreenElement === cab;
    btn.fs.querySelector('span').textContent = on ? 'Tam ekrandan çık' : 'Tam ekran';
    if (on) theater(false);
  });

  // Klavye kısayolları (odak oyundayken tuşlar oyuna gider, burası çalışmaz)
  document.addEventListener('keydown', (e) => {
    const t = e.target;
    if (e.ctrlKey || e.metaKey || e.altKey || (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)))) return;
    const k = e.key.toLowerCase();
    if (k === 'enter' && mode === 'idle' && (t === document.body || cab.contains(t)) && !t.closest?.('button')) { e.preventDefault(); start(); }
    else if (k === 'p') { mode === 'paused' ? resume() : pause(); }
    else if (k === 'f') btn.fs.click();
    else if (k === 'escape' && document.body.classList.contains('theater')) theater(false);
  });

  // Sekme gizlenince oyun kendiliğinden duraklar
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });

  // Oyundan gelen skor mesajları
  window.addEventListener('message', (e) => {
    if (e.source !== frame.contentWindow || !e.data || typeof e.data !== 'object') return;
    const score = Number(e.data.score);
    if (!Number.isFinite(score) || score < 0 || score > 1e9) return;
    const s = Math.floor(score);
    if (e.data.type === 'jamhane:score' || e.data.type === 'jamhane:over') {
      out.score.textContent = String(s);
      if (s > Number(store.get(bestKey) || 0)) { store.set(bestKey, String(s)); out.best.textContent = String(s); }
    }
    if (e.data.type === 'jamhane:over' && mode === 'playing') {
      out.overScore.textContent = `Skor: ${s}`;
      over.hidden = false; over.style.animation = 'none'; void over.offsetWidth; over.style.animation = '';
      clearTimeout(overTimer); overTimer = setTimeout(() => { over.hidden = true; }, 2400);
      sendScore(s);
    }
  });

  // Giriş yapmış kullanıcının skoru oyun bitince skor tablosuna gönderilir (yalnızca eğlence amaçlı, doğrulanmaz)
  const csrf = document.querySelector('input[name="_csrf"]')?.value;
  function sendScore(s) {
    const url = cab.dataset.scoreUrl;
    if (!url || !csrf || s <= 0) return;
    fetch(url, { method: 'POST', headers: { 'x-csrf-token': csrf }, body: new URLSearchParams({ score: String(s) }), credentials: 'same-origin' })
      .then((r) => (r.ok ? r.json() : null)).then((d) => { if (d && d.top) renderBoard(d.top, d.improved); }).catch(() => {});
  }
  function renderBoard(rows, improved) {
    const ol = document.querySelector('[data-leaderboard]');
    if (!ol) return;
    document.querySelector('[data-leaderboard-empty]')?.remove();
    ol.replaceChildren(...rows.map((r, i) => {
      const li = document.createElement('li');
      if (r.me) li.className = improved ? 'me fresh' : 'me';
      const n = document.createElement('span'); n.className = 'pix'; n.textContent = String(i + 1);
      const b = document.createElement('b'); b.textContent = r.name;
      const o = document.createElement('output'); o.textContent = Number(r.score).toLocaleString('tr-TR');
      li.append(n, b, o); return li;
    }));
  }
})();
