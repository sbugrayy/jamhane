import { defineConfig, devices } from '@playwright/test';

const PORT = 4100;
const ci = !!process.env.CI;

export default defineConfig({
  testDir: 'e2e',
  // Testler aynı demo veritabanını paylaşır (ör. oy verme), bu yüzden sırayla çalışır.
  workers: 1,
  fullyParallel: false,
  forbidOnly: ci,
  retries: ci ? 1 : 0,
  timeout: 30_000,
  reporter: ci ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    locale: 'tr-TR',
    timezoneId: 'Europe/Istanbul',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    // Yerelde kurulu Chrome kullanılır; CI'da Playwright'ın Chromium'u indirilir.
    ...(ci ? {} : { channel: 'chrome' }),
  },
  projects: [
    { name: 'masaustu', use: { ...devices['Desktop Chrome'], ...(ci ? {} : { channel: 'chrome' }) } },
    { name: 'mobil', use: { ...devices['Pixel 7'], ...(ci ? {} : { channel: 'chrome' }) }, grep: /@mobil/ },
  ],
  webServer: {
    command: 'npx tsx e2e/sunucu.ts',
    url: `http://localhost:${PORT}/saglik`,
    reuseExistingServer: !ci,
    timeout: 120_000,
    stdout: 'ignore',
    stderr: 'pipe',
  },
});
