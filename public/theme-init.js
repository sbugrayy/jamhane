// Tema tercihi ilk boyamadan önce uygulanır (yanıp sönmeyi önler).
try { const t = localStorage.getItem('jh-theme'); if (t === 'dark' || t === 'light') document.documentElement.dataset.theme = t; } catch {}

// Sayfa geçişi (View Transitions API): yönü ve arada görünen rengi belirler. Bu betik head'de ve erteleme
// olmadan çalıştığı için pagereveal olayından önce kaydolur.
addEventListener('pagereveal', (e) => {
  const vt = e.viewTransition;
  if (!vt) return;
  try {
    const a = navigation.activation;
    if (a && a.navigationType === 'reload') { vt.skipTransition(); return; }
    const back = a && a.navigationType === 'traverse' && a.from && a.entry && a.entry.index < a.from.index;
    if (vt.types) vt.types.add(back ? 'geri' : 'ileri');
  } catch {}
  try {
    const c = sessionStorage.getItem('jh-vt-renk');
    if (c && /^#[0-9a-f]{3,8}$|^rgb/i.test(c)) document.documentElement.style.setProperty('--vt-color', c);
  } catch {}
});
