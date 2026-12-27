import { expect, test, type Page } from '@playwright/test';

/**
 * Linux masaüstü derlemesinin e-imza ve gizlilik metinleri (docs/UDF_EDITOR.md §19.4, AK5).
 *
 *   NEXT_PUBLIC_IS_DESKTOP=1 NEXT_PUBLIC_DESKTOP_PLATFORM=linux npx next dev -p 3102
 *   UDF_DESKTOP_LINUX_APP_URL=http://localhost:3102 npx playwright test desktop-linux
 *
 * Kart ve imza burada denenmez; onu `desktop/test/smoke-linux.mjs` paketle dener.
 */
const LINUX_URL = process.env.UDF_DESKTOP_LINUX_APP_URL;
const BRIDGE = 'http://127.0.0.1:18725';
const AKIS_URL = 'https://akiskart.bilgem.tubitak.gov.tr/destek/';

test.skip(!LINUX_URL, 'UDF_DESKTOP_LINUX_APP_URL yok: Linux masaüstü derlemesi çalışmıyor.');
test.use({ baseURL: LINUX_URL });

async function openSignDialog(page: Page, driver: boolean) {
  const headers = { 'access-control-allow-origin': '*' };
  await page.route(`${BRIDGE}/certificates`, (route) =>
    route.fulfill({ headers, json: { certificates: [] } }),
  );
  await page.route(`${BRIDGE}/health`, (route) =>
    route.fulfill({ headers, json: { ok: true, driver } }),
  );
  await page.goto('/');
  await page.getByRole('button', { name: 'Yeni Belge' }).click();
  await page.locator('.uyap-editor-content').click();
  await page.keyboard.type('Linux');
  await page.getByRole('button', { name: 'İmzala', exact: true }).click();
  return page.getByRole('dialog', { name: 'Belgeyi imzala' });
}

test('sürücü yoksa AKİS indirme sayfasına yönlendirir, köprü kurdurmaz', async ({ page }) => {
  const dialog = await openSignDialog(page, false);
  await expect(dialog.getByRole('alert')).toContainText('Kart sürücüsü bulunamadı');
  await expect(dialog.getByRole('link', { name: 'AKİS sürücüsünü indir' })).toHaveAttribute(
    'href',
    AKIS_URL,
  );
  await expect(dialog.getByRole('link', { name: /Yardımcı/ })).toHaveCount(0);
  await expect(dialog).not.toContainText('Windows');
});

test('sürücü var, kart yoksa kartı takmasını söyler', async ({ page }) => {
  const dialog = await openSignDialog(page, true);
  await expect(dialog.getByRole('alert')).toContainText('Takılı kart bulunamadı');
  await expect(dialog.getByRole('alert')).toContainText('pcscd');
});

test('e-imza ve gizlilik sayfaları Windows anlatmaz', async ({ page }) => {
  await page.goto('/e-imza');
  await expect(page.locator('main')).not.toContainText('Windows');
  await expect(page.getByRole('link', { name: 'Kart sürücüsünü kur' })).toHaveAttribute(
    'href',
    AKIS_URL,
  );
  await page.goto('/gizlilik');
  await expect(page.locator('main')).toContainText('Linux masaüstü uygulaması içindir');
  await expect(page.locator('main')).not.toContainText('Windows');
});
