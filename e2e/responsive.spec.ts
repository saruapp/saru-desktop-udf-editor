import { expect, test, type Page } from '@playwright/test';
import { clientIp } from './helpers';

/** UDF_EDITOR.md §2 — responsive A4 sığdırma (yatay scroll'suz). */
const A4_RATIO = 210 / 297;

test.beforeEach(async ({ page }) => {
  await page.setExtraHTTPHeaders({ 'x-forwarded-for': clientIp() });
  await page.addInitScript(() => {
    try {
      localStorage.setItem('saru:consent', 'denied');
    } catch {
      /* storage yoksa */
    }
  });
});

async function openEditor(page: Page): Promise<void> {
  await page.goto('/');
  await page.getByRole('button', { name: 'Yeni Belge' }).click();
  await expect(page.locator('.uyap-editor-content')).toBeVisible();
  await expect
    .poll(async () =>
      page.locator('.uyap-paper').evaluate((node) => {
        const canvas = node.querySelector('.uyap-canvas');
        if (!canvas) return 0;
        return Number(
          getComputedStyle(canvas).getPropertyValue('--uyap-fit-scale').trim() || 0,
        );
      }),
    )
    .toBeGreaterThan(0);
}

interface FitMetrics {
  paperScrollWidth: number;
  paperClientWidth: number;
  canvasHeight: number;
  fitHeight: number;
  scale: number;
  pageWidth: number;
  pageHeight: number;
  toolbarTransform: string;
}

async function readMetrics(page: Page): Promise<FitMetrics> {
  return page.evaluate(() => {
    const paper = document.querySelector('.uyap-paper') as HTMLElement;
    const canvas = document.querySelector('.uyap-canvas') as HTMLElement;
    const fit = document.querySelector('.uyap-fit') as HTMLElement;
    const pageEl = document.querySelector('.uyap-page') as HTMLElement;
    const toolbar = document.querySelector('.uyap-toolbar') as HTMLElement | null;
    const scale = Number(
      getComputedStyle(canvas).getPropertyValue('--uyap-fit-scale').trim() || '1',
    );
    const rect = pageEl.getBoundingClientRect();
    return {
      paperScrollWidth: paper.scrollWidth,
      paperClientWidth: paper.clientWidth,
      canvasHeight: canvas.scrollHeight,
      fitHeight: fit.getBoundingClientRect().height,
      scale,
      pageWidth: rect.width,
      pageHeight: rect.height,
      toolbarTransform: toolbar ? getComputedStyle(toolbar).transform : 'none',
    };
  });
}

for (const width of [320, 360, 390, 414, 768, 1024, 1440]) {
  test(`responsive A4 — ${width}px: yatay scroll yok, oran korunur`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await openEditor(page);
    const m = await readMetrics(page);

    expect(m.paperScrollWidth).toBeLessThanOrEqual(m.paperClientWidth + 1);
    expect(m.scale).toBeLessThanOrEqual(1);
    expect(m.scale).toBeGreaterThanOrEqual(0.25);
    expect(Math.abs(m.pageWidth / m.pageHeight - A4_RATIO)).toBeLessThan(0.01);
    // .uyap-fit yüksekliği = ceil(canvas yüksekliği × scale)
    expect(m.fitHeight).toBeGreaterThanOrEqual(m.canvasHeight * m.scale - 1);
    expect(m.fitHeight).toBeLessThanOrEqual(m.canvasHeight * m.scale + 2);
    expect(m.toolbarTransform).toBe('none');

    if (width < 768) expect(m.scale).toBeLessThan(1);
    if (width >= 1440) {
      expect(m.scale).toBe(1);
      expect(m.pageWidth).toBeGreaterThanOrEqual(790);
    }
  });
}

test('responsive A4 — 390px: yazma, çok sayfa, cetvel durağı', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openEditor(page);
  const editor = page.locator('.uyap-editor-content');
  await editor.click();
  await page.keyboard.type('Mobilde yazı');
  await expect(editor).toContainText('Mobilde yazı');

  // Yeni sayfa: 2 sayfa, üst üste binmez, fit yüksekliği güncellenir.
  await page.getByRole('button', { name: /Sayfa kesmesi/ }).click();
  await expect(page.locator('.uyap-page')).toHaveCount(2);
  await expect
    .poll(async () => (await readMetrics(page)).canvasHeight)
    .toBeGreaterThan(1200);
  const m = await readMetrics(page);
  expect(m.paperScrollWidth).toBeLessThanOrEqual(m.paperClientWidth + 1);
  expect(m.fitHeight).toBeGreaterThanOrEqual(m.canvasHeight * m.scale - 1);
  const boxes = await page.locator('.uyap-page').evaluateAll((elements) =>
    elements.map((el) => {
      const rect = el.getBoundingClientRect();
      return { top: rect.top, bottom: rect.bottom };
    }),
  );
  expect(boxes[1].top).toBeGreaterThanOrEqual(boxes[0].bottom - 1);

  // Cetvel: track ortasına tıkla → 21/2 - 1.5 = 9 cm (ölçekten bağımsız).
  const track = page.locator('.uyap-ruler-track');
  const trackBox = (await track.boundingBox())!;
  await page.mouse.click(
    trackBox.x + trackBox.width * 0.5,
    trackBox.y + trackBox.height * 0.5,
  );
  const stop = page.locator('.uyap-ruler-stop');
  await expect(stop).toHaveCount(1);
  await expect(stop).toHaveAttribute('aria-label', 'Sekme durağı 9 cm');
});

test('responsive A4 — 390px: tablo sütun sürükleme ölçeğe göre düzeltilir', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openEditor(page);
  const editor = page.locator('.uyap-editor-content');
  await editor.click();
  await page.getByRole('button', { name: /Tablo ekle/ }).click();
  const cell = editor.locator('td, th').first();
  await cell.click();
  await page.keyboard.type('Cokuzunbirkelimecokuzunbirkelime');

  const beforeMetrics = await readMetrics(page);
  expect(beforeMetrics.scale).toBeLessThan(1);
  const before = await cell.evaluate((el) => (el as HTMLElement).offsetWidth);
  const box = (await cell.boundingBox())!;
  await page.mouse.move(box.x + box.width - 2, box.y + 8);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width + 80, box.y + 8, { steps: 8 });
  await page.mouse.up();
  const after = await cell.evaluate((el) => (el as HTMLElement).offsetWidth);

  const layoutDelta = after - before;
  const expected = 80 / beforeMetrics.scale;
  // Görsel 80px sürükleme = layout 80/scale (ölçek < 1 ise 80'den büyük).
  expect(layoutDelta).toBeGreaterThan(80);
  expect(Math.abs(layoutDelta - expected)).toBeLessThan(expected * 0.35);
});

test('responsive A4 — masaüstü cetvel durağı mobil ile aynı cm', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openEditor(page);
  const track = page.locator('.uyap-ruler-track');
  const trackBox = (await track.boundingBox())!;
  await page.mouse.click(
    trackBox.x + trackBox.width * 0.5,
    trackBox.y + trackBox.height * 0.5,
  );
  await expect(page.locator('.uyap-ruler-stop')).toHaveAttribute(
    'aria-label',
    'Sekme durağı 9 cm',
  );
});
