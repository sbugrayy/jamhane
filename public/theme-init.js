// Tema tercihi ilk boyamadan önce uygulanır (yanıp sönmeyi önler).
try { const t = localStorage.getItem('jh-theme'); if (t === 'dark' || t === 'light') document.documentElement.dataset.theme = t; } catch {}
