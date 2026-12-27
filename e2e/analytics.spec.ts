import { expect, test } from '@playwright/test';
import { makeUdfBase64 } from './helpers';

test('env yokken Umami script’i ve tracker DOM’u yok', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('script[data-saru-umami]')).toHaveCount(0);
  await page.goto('/convert');
  await expect(page.locator('script[data-saru-umami]')).toHaveCount(0);
});

test('dönüştürücü olayları gönderilir (format/batch whitelist propları)', async ({
  page,
  request,
}) => {
  await page.addInitScript(() => {
    try {
      localStorage.setItem('saru:consent', 'denied');
    } catch {
      /* storage yoksa */
    }
    const events: Array<{ name: string; data: unknown }> = [];
    (window as unknown as { __umamiEvents: typeof events }).__umamiEvents =
      events;
    (window as unknown as { umami: unknown }).umami = {
      track: (name: string, data?: unknown) =>
        events.push({ name, data: data ?? null }),
    };
  });
  const udf = await makeUdfBase64(request, '<p>Analytics testi</p>');
  await page.goto('/convert');
  await page.getByLabel('UDF dosyaları seç').setInputFiles({
    name: 'analitik.udf',
    mimeType: 'application/udf',
    buffer: Buffer.from(udf, 'base64'),
  });
  await page.getByLabel('Hedef format').selectOption('pdf');
  const download = page.waitForEvent('download');
  await page
    .getByRole('button', { name: /Dönüştür ve indir|ZIP olarak indir/ })
    .click();
  await download;

  const events = await page.evaluate(
    () =>
      (
        window as unknown as {
          __umamiEvents: Array<{ name: string; data: unknown }>;
        }
      ).__umamiEvents,
  );
  expect(events).toContainEqual({
    name: 'convert-submit',
    data: { format: 'pdf', batch: false },
  });
  expect(events).toContainEqual({
    name: 'convert-done',
    data: { format: 'pdf', batch: false },
  });
  for (const event of events) {
    if (event.data && typeof event.data === 'object') {
      expect(Object.keys(event.data as object).sort()).toEqual(
        expect.arrayContaining([]),
      );
      for (const key of Object.keys(event.data as object)) {
        expect(['format', 'batch', 'stage', 'type', 'code', 'mode', 'source'])
          .toContain(key);
      }
    }
  }
});

test('editör indirme olayları + çerez red olayı gönderilir', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const events: Array<{ name: string; data: unknown }> = [];
    (window as unknown as { __umamiEvents: typeof events }).__umamiEvents =
      events;
    (window as unknown as { umami: unknown }).umami = {
      track: (name: string, data?: unknown) =>
        events.push({ name, data: data ?? null }),
    };
  });
  await page.goto('/');
  await page
    .getByRole('region', { name: 'Çerez onayı' })
    .getByRole('button', { name: 'Yalnızca gerekli' })
    .click();
  await expect(
    page.getByRole('region', { name: 'Çerez onayı' }),
  ).toHaveCount(0);

  await page.getByRole('button', { name: 'Yeni Belge' }).click();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: /UDF indir/ }).click();
  await download;

  const names = await page.evaluate(() =>
    (
      window as unknown as {
        __umamiEvents: Array<{ name: string; data: unknown }>;
      }
    ).__umamiEvents.map((event) => event.name),
  );
  expect(names).toContain('consent-deny');
  expect(names).toContain('udf-export');
});
