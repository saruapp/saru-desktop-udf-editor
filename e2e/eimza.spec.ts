import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    try {
      localStorage.setItem('saru:consent', 'denied');
    } catch {
      /* storage yoksa */
    }
  });
});

test('e-imza rehberi: metadata, JSON-LD, indirme bağlantıları ve SSS', async ({
  page,
}) => {
  await page.goto('/e-imza');
  await expect(page).toHaveTitle(/UDF E-İmza — USB akıllı kart ile belge imzalama/);
  await expect(page.locator('h1')).toHaveCount(1);
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
    'href',
    'https://editor.saruapp.tech/e-imza',
  );

  const types = await page
    .locator('script[type="application/ld+json"]')
    .evaluateAll((nodes) =>
      nodes.map((node) => (JSON.parse(node.textContent ?? '{}') as { '@type'?: string })['@type']),
    );
  expect(types).toEqual(expect.arrayContaining(['FAQPage', 'HowTo', 'BreadcrumbList']));

  // OS'ye uygun GitHub Releases asset bağlantıları + protokol bağlantısı
  await expect(page.locator('a[href="saru-eimza://health"]')).toBeVisible();
  for (const asset of [
    'saru-eimza-bridge-windows-x64.exe',
    'saru-eimza-bridge-macos-x64.dmg',
    'saru-eimza-bridge-linux-x64.AppImage',
  ]) {
    await expect(
      page.locator(
        `a[href="https://github.com/saruapp/saru-eimza-bridge/releases/latest/download/${asset}"]`,
      ),
    ).toBeVisible();
  }

  // Görünür SSS ile FAQPage JSON-LD aynı soruları taşır
  const summaries = await page.locator('.faq-item summary').allTextContents();
  expect(summaries.length).toBe(4);
  expect(summaries[0]).toContain('elektronik imza ile nasıl imzalarım');

  // Menü ve alt bilgiden sayfaya erişim
  await expect(page.locator('.site-header a[href="/e-imza"]')).toBeVisible();
  await expect(page.locator('.site-footer a[href="/e-imza"]')).toBeVisible();
});
