// README için ekran görüntüleri. Çalıştırma: npm run ekran (çıktı: docs/img/*.png)
import { test, expect, type Page } from '@playwright/test';
import { join } from 'node:path';
import { girisYap } from './yardimci.js';

const IMG = join(import.meta.dirname, '..', 'docs', 'img');
const kaydet = (page: Page, ad: string, tam = false) => page.screenshot({ path: join(IMG, `${ad}.png`), fullPage: tam, animations: 'disabled' });
const bekle = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Ana sayfadaki 3B sahne ve GSAP paketlerinin yüklenip çizilmesini bekler. */
async function hareketHazir(page: Page) {
  await page.mouse.move(900, 300);
  await expect(page.locator('.hero-3d.hazir canvas')).toBeVisible({ timeout: 15_000 });
  await page.mouse.move(980, 260, { steps: 8 });
  await bekle(1500);
}

test.describe.configure({ mode: 'serial' });

test('ana sayfa ve jam yolculuğu', async ({ page }) => {
  await page.goto('/');
  await hareketHazir(page);
  await kaydet(page, 'ana-sayfa');
  // İlerleme çizgisi kaydırmaya bağlı dolar: bölüm ekranın üstüne yaklaşana kadar kaydır
  await page.evaluate(() => { const y = document.querySelector('.yolculuk')!.getBoundingClientRect().top + scrollY; scrollTo(0, y - 40); });
  await page.mouse.move(640, 520, { steps: 10 });
  await bekle(2500);
  await page.locator('.yolculuk').screenshot({ path: join(IMG, 'yolculuk.png') });
});

test('etkinlik, galeri, kabin ve arşiv', async ({ page }) => {
  // Kaydırmaya bağlı belirme efektleri ekranın altındaki bölümü yarı saydam yakalamasın
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/e/game-jam-2026');
  await bekle(800);
  await kaydet(page, 'etkinlik');

  await page.goto('/oyunlar');
  await bekle(600);
  await kaydet(page, 'galeri');

  await page.goto('/oyun/1');
  await page.getByRole('button', { name: 'Başlat' }).click();
  await bekle(2500);
  await kaydet(page, 'oyun-kabini');

  await page.setViewportSize({ width: 1280, height: 1200 }); // podyum da görünsün
  await page.goto('/arsiv/yaz-kampi-2025');
  await bekle(800);
  await kaydet(page, 'arsiv');
});

test('organizatör paneli ve salon ekranı', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await girisYap(page, 'organizator@jamhane.test');
  await page.goto('/org/2');
  await bekle(600);
  await kaydet(page, 'organizator-paneli');
  await page.goto('/org/2/basvurular');
  await bekle(600);
  await kaydet(page, 'basvurular');
  await page.goto('/org/2/canli');
  await bekle(1000);
  await kaydet(page, 'salon-ekrani');
});

test('takım alanı', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await girisYap(page, 'p5@ogr.balikesir.edu.tr');
  await page.goto('/takim/4');
  await bekle(600);
  await kaydet(page, 'takim-alani');
});

test('gece bahçesi', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('jh-theme', 'dark'));
  await page.goto('/oyunlar');
  const bahce = page.locator('[data-bahce]');
  await bahce.scrollIntoViewIfNeeded();
  await bekle(2500);
  await bahce.screenshot({ path: join(IMG, 'bahce-gece.png') });
});

test('mobil görünüm', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: 'light' });
  const page = await ctx.newPage();
  const kareler: string[] = [];
  const cek = async () => kareler.push((await page.screenshot({ animations: 'disabled' })).toString('base64'));
  await page.goto('/');
  await page.mouse.move(200, 300);
  await expect(page.locator('.hero-3d.hazir canvas')).toBeVisible({ timeout: 15_000 });
  await bekle(1500);
  await cek();
  await page.goto('/oyun/1');
  await page.getByRole('button', { name: 'Başlat' }).click();
  await bekle(2000);
  await cek();
  await girisYap(page, 'organizator@jamhane.test', '/org/2/takimlar');
  await bekle(600);
  await cek();
  // Üç telefon ekranını yan yana tek görselde birleştir
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.setContent(`<body style="margin:0;background:#1b1f3b;display:flex;gap:40px;justify-content:center;align-items:center;height:900px">
    ${kareler.map((k) => `<img src="data:image/png;base64,${k}" style="width:340px;border-radius:28px;border:8px solid #0d0f22;box-shadow:0 20px 50px rgba(0,0,0,.45)">`).join('')}</body>`);
  await page.screenshot({ path: join(IMG, 'mobil.png') });
  await ctx.close();
});
