import { test, expect } from '@playwright/test';
import { girisYap, yatayTasma } from './yardimci.js';

test.describe('Giriş ve roller', () => {
  test('yanlış parola hangi alanın hatalı olduğunu söylemez', async ({ page }) => {
    await page.goto('/giris');
    await page.getByLabel('E-posta').fill('p5@ogr.balikesir.edu.tr');
    await page.getByLabel('Parola').fill('yanlis-parola');
    await page.getByRole('button', { name: 'Giriş yap' }).click();
    await expect(page.locator('.flash')).toHaveText('E-posta veya parola hatalı.');
    await expect(page).toHaveURL(/\/giris/);
  });

  test('katılımcı giriş yapar, panelinde takımını görür, çıkış yapar', async ({ page }) => {
    await girisYap(page, 'p5@ogr.balikesir.edu.tr');
    await expect(page).toHaveURL(/\/panel/);
    await expect(page.locator('main')).toContainText('Kayıp Sprite');
    await page.getByRole('button', { name: 'Çıkış' }).click();
    await expect(page.getByRole('link', { name: 'Giriş' })).toBeVisible();
  });

  test('katılımcı organizatör paneline giremez', async ({ page }) => {
    await girisYap(page, 'p5@ogr.balikesir.edu.tr');
    const yanit = await page.goto('/org/2');
    expect(yanit?.status()).toBe(403);
  });

  test('organizatör oyunu yayınlar, takım üyesi kendi oyununa oy veremez, başkası bir kez oy verir', async ({ browser }) => {
    const oturum = async (eposta: string) => { const ctx = await browser.newContext(); const page = await ctx.newPage(); await girisYap(page, eposta); return { ctx, page }; };

    const org = await oturum('organizator@jamhane.test');
    await org.page.goto('/org/2/jam');
    await org.page.getByRole('row', { name: /Kayıp Sprite/ }).getByRole('button', { name: 'Onayla ve yayınla' }).click();
    await expect(org.page.locator('.flash')).toHaveText('Oyun yayınlandı.');
    await org.ctx.close();

    const uye = await oturum('p5@ogr.balikesir.edu.tr');
    await uye.page.goto('/oyunlar?q=Kayıp Kare');
    await uye.page.locator('.game-tile', { hasText: 'Kayıp Kare' }).click();
    await uye.page.getByRole('button', { name: 'Bu oyuna oy ver' }).click();
    await expect(uye.page.locator('body')).toContainText('Kendi takımının oyununa oy veremezsin');
    await uye.ctx.close();

    const ziyaretci = await oturum('p11@ogr.balikesir.edu.tr');
    await ziyaretci.page.goto('/oyunlar?q=Kayıp Kare');
    await ziyaretci.page.locator('.game-tile', { hasText: 'Kayıp Kare' }).click();
    await ziyaretci.page.getByRole('button', { name: 'Bu oyuna oy ver' }).click();
    await expect(ziyaretci.page.locator('.flash')).toHaveText('Oy verildi, teşekkürler!');
    await expect(ziyaretci.page.locator('main')).toContainText('Bu oyuna oy verdin.');
    await expect(ziyaretci.page.getByRole('button', { name: 'Bu oyuna oy ver' })).toHaveCount(0);
    await ziyaretci.ctx.close();
  });

  test('organizatör paneli mobilde yana taşmaz, etkin sekme görünür @mobil', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'Yalnızca mobil görünümde');
    await girisYap(page, 'organizator@jamhane.test');
    for (const sekme of ['', '/basvurular', '/takimlar', '/juri', '/sertifikalar']) {
      await page.goto(`/org/2${sekme}`);
      expect(await yatayTasma(page), sekme || 'özet').toBe(0);
      await expect(page.locator('.org-side nav a[aria-current="page"]')).toBeInViewport();
    }
  });
});
