import { expect, test } from '@playwright/test';

test('ilk ziyaret: onay banner’ı çıkar; "Yalnızca gerekli" reklamı kapatır ve kalıcıdır', async ({
  page,
}) => {
  await page.goto('/');
  const banner = page.getByRole('region', { name: 'Çerez onayı' });
  await expect(banner).toBeVisible();
  await expect(banner).toContainText('KVKK Aydınlatma Metni');
  // Onay yokken reklam script'i yüklenmez; yeri boş kalır (§11 madde 8).
  await expect(page.locator('script[src*="adsbygoogle.js"]')).toHaveCount(0);
  await expect(page.locator('.ad-rail-left .ad-slot')).toHaveText('');

  await banner.getByRole('button', { name: 'Yalnızca gerekli' }).click();
  await expect(banner).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem('saru:consent'))).toBe(
    'denied',
  );
  await expect(page.locator('script[src*="adsbygoogle.js"]')).toHaveCount(0);

  // Tercih kalıcıdır: yenilemede banner tekrar çıkmaz.
  await page.reload();
  await expect(page.getByRole('region', { name: 'Çerez onayı' })).toHaveCount(
    0,
  );
  expect(await page.evaluate(() => localStorage.getItem('saru:consent'))).toBe(
    'denied',
  );
  await expect(page.locator('script[src*="adsbygoogle.js"]')).toHaveCount(0);

  // Footer'dan "Çerez tercihleri" modalı açılır.
  await page
    .locator('.site-footer')
    .getByRole('button', { name: 'Çerez tercihleri' })
    .click();
  const dialog = page.getByRole('dialog', { name: 'Çerez Tercihleri' });
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText('Reddedildi');
  await dialog.getByRole('button', { name: 'Kapat' }).click();
  await expect(dialog).toHaveCount(0);
});

test('Kabul Et onayı kaydeder; modalden red sayfayı yenileyerek geri alır', async ({
  page,
}) => {
  await page.goto('/');
  const banner = page.getByRole('region', { name: 'Çerez onayı' });
  await banner.getByRole('button', { name: 'Kabul Et' }).click();
  await expect(banner).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem('saru:consent'))).toBe(
    'granted',
  );
  // Build-time ADSENSE_CLIENT env yoksa onaylansa da script yüklenmez.
  await expect(page.locator('script[src*="adsbygoogle.js"]')).toHaveCount(0);

  await page
    .locator('.site-footer')
    .getByRole('button', { name: 'Çerez tercihleri' })
    .click();
  const dialog = page.getByRole('dialog', { name: 'Çerez Tercihleri' });
  await expect(dialog).toContainText('Kabul edildi');
  await dialog.getByRole('button', { name: 'Yalnızca gerekli' }).click();
  await page.waitForLoadState('load');
  expect(await page.evaluate(() => localStorage.getItem('saru:consent'))).toBe(
    'denied',
  );
  await expect(page.getByRole('region', { name: 'Çerez onayı' })).toHaveCount(
    0,
  );
  await expect(page.locator('script[src*="adsbygoogle.js"]')).toHaveCount(0);
});

test('KVKK sayfası: içerik, çerez tercihleri bağlantısı ve footer KVKK linki', async ({
  page,
}) => {
  await page.goto('/kvkk');
  await expect(
    page.getByRole('heading', { name: 'KVKK Aydınlatma Metni' }),
  ).toBeVisible();
  await expect(page.locator('.legal-doc')).toContainText('Veri sorumlusu');
  await expect(page.locator('.legal-doc')).toContainText('15 dakika');
  await expect(page.locator('.legal-doc')).toContainText(
    'destek@saruapp.tech',
  );
  // Metin içindeki "Çerez tercihleri" bağlantısı modalı açar.
  await page
    .locator('.legal-doc .consent-inline-link')
    .click();
  const dialog = page.getByRole('dialog', { name: 'Çerez Tercihleri' });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Kapat' }).click();
  await expect(dialog).toHaveCount(0);

  // Footer'da KVKK linki ve çerez tercihleri düğmesi bulunur.
  const footer = page.locator('.site-footer');
  await expect(footer.locator('a[href="/kvkk"]')).toBeVisible();
  await expect(
    footer.getByRole('button', { name: 'Çerez tercihleri' }),
  ).toBeVisible();
});

test('Gizlilik sayfası KVKK metnine ve çerez tercihlerine bağlantı verir', async ({
  page,
}) => {
  await page.goto('/gizlilik');
  await expect(page.locator('main a[href="/kvkk"]')).toBeVisible();
  await expect(page.locator('main')).toContainText('destek@saruapp.tech');
  await expect(page.locator('main')).toContainText('Sitenin kendi çerezi yoktur');
  await expect(
    page.locator('main .consent-inline-link'),
  ).toContainText('Çerez tercihleri');
});
