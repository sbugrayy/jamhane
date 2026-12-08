import { config } from './config.js';
import { migrate, q } from './db/index.js';
import { createApp, createGamesApp } from './app.js';
import { processOutbox } from './lib/mail.js';
import { expireInvitations } from './services/selection.js';

migrate();
const app = createApp();
app.listen(config.port, () => console.log(`JAMHANE → ${config.baseUrl}`));
createGamesApp().listen(config.gamesPort, () => console.log(`Oyun sandbox → ${config.gamesOrigin}`));

// Arka plan işleri istekleri bloklamaz: e-posta kuyruğu, süresi dolan davetler, eski oturumlar.
setInterval(() => {
  processOutbox().catch((e) => console.error('outbox', e.message));
  try { expireInvitations(); } catch (e) { console.error('expire', (e as Error).message); }
  q.run(`DELETE FROM sessions WHERE expires_at < ?`, new Date().toISOString());
}, 30_000).unref();
processOutbox().catch(() => {});
