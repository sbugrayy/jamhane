import { test, expect } from '@playwright/test';
import { konsolHatalari, yatayTasma } from './yardimci.js';

test.describe('Herkese açık sayfalar', () => {
  test('ana sayfa açılır, kaydırma animasyonları devreye girer @mobil', async ({ page }) => {
    const hatalar = konsolHatalari(page);
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Bir oyun.');
    await expect(page.getByRole('heading', { name: /Başvurudan ödül törenine/ })).toBeVisible();
    // Kaydırma animasyonları (GSAP) devreye girer
    await page.mouse.wheel(0, 400);
    await expect(page.locator('html.fx-hazir')).toHaveCount(1, { timeout: 10_000 });
    await expect.poll(() => yatayTasma(page)).toBe(0);
    expect(hatalar).toEqual([]);
  });

  test('etkinlik kartından etkinlik sayfasına gidilir', async ({ page }) => {
    await page.goto('/');
    await page.locator('a.cart', { hasText: 'Game Jam 2026' }).click();
    await expect(page).toHaveURL(/\/e\/game-jam-2026$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(/Game Jam 2026/);
  });

  test('oyun galerisinde arama sonuçları süzer', async ({ page }) => {
    await page.goto('/oyunlar');
    const kartlar = page.locator('.game-tile');
    const toplam = await kartlar.count();
    expect(toplam).toBeGreaterThan(1);
    await page.getByPlaceholder('Oyun veya takım ara').fill('Fener');
    await page.getByPlaceholder('Oyun veya takım ara').press('Enter');
    await expect(page).toHaveURL(/q=Fener/);
    await expect(kartlar).toHaveCount(1);
    await expect(kartlar.first()).toContainText('Fener');
  });

  test('oyun kabini oyunu ayrı origin ve sandbox ile başlatır', async ({ page }) => {
    await page.goto('/oyunlar?q=Fener');
    await page.locator('.game-tile').first().click();
    const cerceve = page.locator('iframe[data-frame]');
    await expect(cerceve).toBeHidden();
    await page.getByRole('button', { name: 'Başlat' }).click();
    await expect(cerceve).toBeVisible();
    await expect(cerceve).toHaveAttribute('sandbox', 'allow-scripts allow-pointer-lock');
    const src = await cerceve.getAttribute('src');
    expect(new URL(src!).port).toBe('4101');
  });

  test('tema değiştirilince seçim yeniden yüklemede korunur', async ({ page }) => {
    await page.goto('/');
    const tema = () => page.evaluate(() => document.documentElement.dataset.theme ?? '');
    const once = await tema();
    await page.getByRole('button', { name: 'Açık/koyu tema değiştir' }).click();
    const sonra = await tema();
    expect(sonra).not.toBe(once);
    await page.reload();
    expect(await tema()).toBe(sonra);
  });

  test('geçersiz belge kodu doğrulanmaz', async ({ page }) => {
    await page.goto('/dogrula');
    await page.getByRole('textbox').first().fill('JH-YOK-0000');
    await page.getByRole('textbox').first().press('Enter');
    await expect(page.locator('main')).toContainText(/bulunamadı|geçersiz/i);
  });
});

test.describe('Mobil', () => {
  test('menü düğmesi gezinmeyi açıp kapatır @mobil', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'Yalnızca mobil görünümde');
    await page.goto('/');
    const dugme = page.getByRole('button', { name: 'Menü' });
    await expect(dugme).toHaveAttribute('aria-expanded', 'false');
    await expect(page.getByRole('link', { name: 'Oyunlar', exact: true })).toBeHidden();
    await dugme.click();
    await expect(dugme).toHaveAttribute('aria-expanded', 'true');
    await page.getByRole('link', { name: 'Oyunlar', exact: true }).click();
    await expect(page).toHaveURL(/\/oyunlar$/);
  });

  test('herkese açık sayfalarda yatay taşma yok @mobil', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'Yalnızca mobil görünümde');
    for (const yol of ['/', '/oyunlar', '/oyun/1', '/e/game-jam-2026', '/e/kis-jam-2027', '/arsiv', '/dogrula', '/giris']) {
      await page.goto(yol);
      expect(await yatayTasma(page), yol).toBe(0);
    }
  });
});
