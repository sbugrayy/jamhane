// Tema tercihi ilk boyamadan önce uygulanır (yanıp sönmeyi önler).
try { const t = localStorage.getItem('jh-theme'); if (t === 'dark' || t === 'light') document.documentElement.dataset.theme = t; } catch {}

// Sayfa geçişi: yeni sayfa, önceki sayfada tıklanan noktadan açılan bir "iris" ile gelir (View Transitions API).
// Bu betik head'de ve erteleme olmadan çalıştığı için pagereveal olayından önce kaydolur.
addEventListener('pagereveal', (e) => {
  if (!e.viewTransition) return;
  try {
    const p = JSON.parse(sessionStorage.getItem('jh-vt') || 'null');
    sessionStorage.removeItem('jh-vt');
    const r = document.documentElement.style;
    if (p && Date.now() - p.t < 5000) { r.setProperty('--vt-x', p.x + 'px'); r.setProperty('--vt-y', p.y + 'px'); }
    else { r.removeProperty('--vt-x'); r.removeProperty('--vt-y'); }
  } catch {}
});
