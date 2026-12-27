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

const SITE = 'https://editor.saruapp.tech';

async function jsonLdTypes(page: import('@playwright/test').Page): Promise<string[]> {
  return page.locator('script[type="application/ld+json"]').evaluateAll(
    (nodes) =>
      nodes.map((node) => {
        const parsed = JSON.parse(node.textContent ?? '{}') as { '@type'?: string };
        return parsed['@type'] ?? '';
      }),
  );
}

test('robots.txt ve sitemap.xml tüm rotaları ve şablonları içerir', async ({
  request,
}) => {
  const robots = await request.get('/robots.txt');
  expect(robots.status()).toBe(200);
  const robotsText = await robots.text();
  expect(robotsText).toContain('Allow: /');
  expect(robotsText).toContain('Disallow: /api/');
  expect(robotsText).toContain(`${SITE}/sitemap.xml`);

  const sitemap = await request.get('/sitemap.xml');
  expect(sitemap.status()).toBe(200);
  const xml = await sitemap.text();
  for (const path of ['/', '/convert', '/sablonlar', '/e-imza', '/kvkk', '/gizlilik', '/sablonlar/son-tutanak', '/sablonlar/davet-mektubu']) {
    expect(xml).toContain(`${SITE}${path}`);
  }
  // 6 statik rota + 8 şablon detayı
  expect((xml.match(/<url>/g) ?? []).length).toBe(14);
});

test('ana sayfa metadata, canonical, OG/Twitter ve JSON-LD (UI FAQ ile birebir)', async ({
  page,
}) => {
  await page.goto('/');
  await expect(page).toHaveTitle(/Ücretsiz UYAP UDF Editör/);
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
    'href',
    /^https:\/\/editor\.saruapp\.tech\/?$/,
  );
  const description = await page
    .locator('meta[name="description"]')
    .getAttribute('content');
  expect(description?.length).toBeGreaterThan(50);
  expect(description?.length).toBeLessThanOrEqual(160);
  await expect(page.locator('meta[property="og:title"]')).toHaveAttribute(
    'content',
    /Ücretsiz UYAP UDF Editör/,
  );
  await expect(page.locator('meta[property="og:image"]')).toHaveAttribute(
    'content',
    /\/og\/editor-og\.png/,
  );
  await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute(
    'content',
    'summary_large_image',
  );
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
    'content',
    /index, follow/i,
  );
  await expect(page.locator('link[rel="icon"]')).not.toHaveCount(0);

  const types = await jsonLdTypes(page);
  expect(types).toEqual(
    expect.arrayContaining([
      'WebSite',
      'SoftwareApplication',
      'FAQPage',
      'BreadcrumbList',
    ]),
  );

  // UI SSS metni FAQPage JSON-LD ile birebir aynı olmalı.
  const faqJson = await page
    .locator('script[type="application/ld+json"]')
    .evaluateAll((nodes) => {
      for (const node of nodes) {
        const parsed = JSON.parse(node.textContent ?? '{}') as {
          '@type'?: string;
          mainEntity?: Array<{
            name?: string;
            acceptedAnswer?: { text?: string };
          }>;
        };
        if (parsed['@type'] === 'FAQPage') return parsed.mainEntity ?? [];
      }
      return [];
    });
  const summaryTexts = await page
    .locator('.faq-item summary')
    .allTextContents();
  expect(faqJson.length).toBe(7);
  expect(summaryTexts).toEqual(faqJson.map((item) => item.name));
  const firstAnswer = await page
    .locator('.faq-item')
    .first()
    .locator('p')
    .textContent();
  expect(firstAnswer?.trim()).toBe(faqJson[0].acceptedAnswer?.text);

  // SEO metni ve iç bağlantılar
  const seoWords = (
    await page.locator('.seo-content').innerText()
  ).trim().split(/\s+/).length;
  expect(seoWords).toBeGreaterThan(150);

  const footer = page.locator('.site-footer');
  for (const href of ['/', '/convert', '/sablonlar', '/e-imza', '/kvkk', '/gizlilik']) {
    await expect(footer.locator(`a[href="${href}"]`)).toBeVisible();
  }
});

test('convert, şablonlar, şablon detayı ve gizlilik sayfaları eşsiz metadata taşır', async ({
  page,
}) => {
  const pages = [
    {
      path: '/convert',
      title: /UYAP UDF Dönüştürücü/,
      canonical: `${SITE}/convert`,
      ld: 'HowTo',
    },
    {
      path: '/sablonlar',
      title: /Arabuluculuk Belge Şablonları/,
      canonical: `${SITE}/sablonlar`,
      ld: 'HowTo',
    },
    {
      path: '/sablonlar/son-tutanak',
      title: /Son Tutanak şablonu — düzenle ve indir/,
      canonical: `${SITE}/sablonlar/son-tutanak`,
      ld: 'HowTo',
    },
    {
      path: '/e-imza',
      title: /UDF E-İmza — USB akıllı kart ile belge imzalama/,
      canonical: `${SITE}/e-imza`,
      ld: 'HowTo',
    },
    {
      path: '/kvkk',
      title: /KVKK Aydınlatma Metni — UDF Editör/,
      canonical: `${SITE}/kvkk`,
      ld: 'BreadcrumbList',
    },
    {
      path: '/gizlilik',
      title: /Gizlilik Politikası — UDF Editör/,
      canonical: `${SITE}/gizlilik`,
      ld: 'BreadcrumbList',
    },
  ];
  const titles = new Set<string>();
  for (const item of pages) {
    await page.goto(item.path);
    await expect(page).toHaveTitle(item.title);
    titles.add((await page.title()).trim());
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
      'href',
      item.canonical,
    );
    const types = await jsonLdTypes(page);
    expect(types).toContain(item.ld);
    expect(types).toContain('BreadcrumbList');
    // H1 rota başına tek
    await expect(page.locator('h1')).toHaveCount(1);
  }
  expect(titles.size).toBe(pages.length);
});

test('reklam yuvaları sabit yükseklikte rezerve ve lazy yükleme kancası yok (env yok)', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  const slot = page.locator('.ad-rail-left .ad-slot');
  await expect(slot).toBeVisible();
  const minHeight = await slot.evaluate(
    (node) => getComputedStyle(node).minHeight,
  );
  expect(minHeight).toBe('600px');
  // Fake pub ID yokken adsbygoogle script'i yüklenmez.
  await expect(
    page.locator('script[src*="adsbygoogle.js"]'),
  ).toHaveCount(0);
});

test('LCP perf smoke: ana sayfa LCP eşiği (2.5s) altında', async ({ page }) => {
  await page.addInitScript(() => {
    const entries: number[] = [];
    (window as unknown as { __lcp: number[] }).__lcp = entries;
    try {
      const observer = new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          if ('startTime' in entry) entries.push(entry.startTime);
        }
      });
      observer.observe({ type: 'largest-contentful-paint', buffered: true });
    } catch {
      /* desteklenmiyorsa test fallback ile devam eder */
    }
  });
  await page.goto('/', { waitUntil: 'load' });
  await page.waitForTimeout(500);
  const lcp = await page.evaluate(() => {
    const buffered = performance.getEntriesByType('largest-contentful-paint') as Array<
      PerformanceEntry & { startTime: number }
    >;
    const collected =
      (window as unknown as { __lcp?: number[] }).__lcp ?? [];
    const times = [
      ...buffered.map((entry) => entry.startTime),
      ...collected,
    ].filter((value) => Number.isFinite(value) && value > 0);
    return times.length > 0 ? Math.max(...times) : null;
  });
  expect(lcp).not.toBeNull();
  expect(lcp!).toBeLessThanOrEqual(2500);
});
