import { expect, type Page } from '@playwright/test';

/** Demo hesaplarının ortak parolası (src/db/seed.ts, docs/DEMO.md). Yalnızca yerel test verisidir. */
export const DEMO_PAROLA = 'Jamhane2026!';

export async function girisYap(page: Page, eposta: string, sonraki = '/panel') {
  await page.goto(`/giris?next=${encodeURIComponent(sonraki)}`);
  await page.getByLabel('E-posta').fill(eposta);
  await page.getByLabel('Parola').fill(DEMO_PAROLA);
  await page.getByRole('button', { name: 'Giriş yap' }).click();
  await expect(page).not.toHaveURL(/\/giris/);
}

/** Sayfada yatay kaydırma çıkaran bir taşma var mı. */
export async function yatayTasma(page: Page) {
  return page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
}

/** Konsol hatalarını toplar; testin sonunda boş olmalı. */
export function konsolHatalari(page: Page) {
  const hatalar: string[] = [];
  page.on('console', (m) => { if (m.type() === 'error') hatalar.push(m.text()); });
  page.on('pageerror', (e) => hatalar.push(e.message));
  return hatalar;
}
