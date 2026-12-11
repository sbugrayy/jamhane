// README görsellerini (docs/img) yeniden üretir: npm run ekran
// Demo verisiyle ayrı bir sunucu açar (e2e/sunucu.ts), geliştirme veritabanına dokunmaz.
import { defineConfig } from '@playwright/test';
import base from './playwright.config.js';

export default defineConfig({
  ...base,
  testDir: 'e2e',
  testMatch: 'ekran-goruntuleri.ts',
  projects: undefined,
  retries: 0,
  timeout: 120_000,
  reporter: 'list',
  use: { ...base.use, viewport: { width: 1280, height: 800 }, colorScheme: 'light', trace: 'off', screenshot: 'off' },
  webServer: { ...(base.webServer as object), reuseExistingServer: false } as typeof base.webServer,
});
