import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';

/**
 * Üst çubuktaki masaüstü sürüm numarası (docs/UDF_EDITOR.md §18).
 *
 * Masaüstü testleri `desktop-legal.spec.ts` gibi ayrı bir sunucu ister:
 *
 *   NEXT_PUBLIC_IS_DESKTOP=1 NEXT_PUBLIC_DESKTOP_VERSION=<masaüstü package.json sürümü> \
 *     npx next dev -p 3101
 *   UDF_DESKTOP_APP_URL=http://localhost:3101 npx playwright test desktop-version
 *
 * Site testi (AK2) olağan web sunucusunda koşar. O sunucu `NEXT_PUBLIC_DESKTOP_VERSION`
 * verilerek açılırsa test daha sıkıdır: değişken tanımlıyken de sürüm görünmemelidir.
 */
const DESKTOP_URL = process.env.UDF_DESKTOP_APP_URL;
const { version: VERSION } = JSON.parse(
  readFileSync(join(__dirname, '..', 'desktop', 'package.json'), 'utf8'),
) as { version: string };

const PAGES = [
  '/',
  '/convert',
  '/sablonlar',
  '/sablonlar/davet-mektubu',
  '/e-imza',
  '/kvkk',
  '/gizlilik',
];

/** Numara tek başına yazılmaz; SARU'nun sürümü sanılmasın diye uygulamanın adıyla durur. */
const versionLabel = (page: Page) =>
  page.locator('.site-header').getByText(`UDF Editör ${VERSION}`, { exact: true });

async function box(page: Page, selector: string) {
  const rect = await page.locator(selector).boundingBox();
  if (!rect) throw new Error(`${selector} görünmüyor`);
  return rect;
}

test.describe('masaüstü', () => {
  test.skip(!DESKTOP_URL, 'UDF_DESKTOP_APP_URL yok: masaüstü derlemesi çalışmıyor.');
  test.use({ baseURL: DESKTOP_URL });

  test('AK1: her sayfada aynı yerde package.json sürümü görünür', async ({ page }) => {
    const places: string[] = [];
    for (const path of PAGES) {
      const response = await page.goto(path);
      expect(response?.status(), path).toBe(200);
      await expect(versionLabel(page), path).toBeVisible({ timeout: 5_000 });
      const rect = (await versionLabel(page).boundingBox())!;
      places.push(`${Math.round(rect.x)},${Math.round(rect.y)}`);
    }
    expect(new Set(places).size, places.join(' ')).toBe(1);
  });

  for (const width of [960, 1320]) {
    test(`AK3: ${width} pikselde sığar, menüyü ve üst çubuğu oynatmaz`, async ({ page }) => {
      await page.setViewportSize({ width, height: 860 });
      await page.goto('/');
      await expect(versionLabel(page)).toBeVisible({ timeout: 5_000 });

      const label = (await versionLabel(page).boundingBox())!;
      const logo = await box(page, '.site-header .brand');
      const nav = await box(page, '.site-nav');
      const header = await box(page, '.site-header');
      expect(label.x).toBeGreaterThanOrEqual(logo.x + logo.width);
      expect(label.x + label.width).toBeLessThan(nav.x);
      expect(label.y).toBeGreaterThanOrEqual(header.y);
      expect(label.y + label.height).toBeLessThanOrEqual(header.y + header.height);
      // Logo çubuğun ortasında kalır (çubuğun altında 1 piksel çizgi vardır).
      const middle = header.y + header.height / 2;
      expect(Math.abs(logo.y + logo.height / 2 - middle)).toBeLessThanOrEqual(1);

      // Yazı hiç olmasaydı menü ve çubuk nerede dururdu?
      await versionLabel(page).evaluate((element) => {
        (element as HTMLElement).style.display = 'none';
      });
      expect(await box(page, '.site-nav')).toEqual(nav);
      expect(await box(page, '.site-header')).toEqual(header);
    });
  }
});

test('AK2: editör sitesinde sürüm görünmez', async ({ page }) => {
  for (const path of PAGES) {
    await page.goto(path);
    await expect(page.locator('.site-header .site-nav')).toBeVisible();
    await expect(page.locator('.site-header'), path).not.toContainText(/\d+\.\d+\.\d+/);
  }
});
