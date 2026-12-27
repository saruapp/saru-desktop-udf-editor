import { expect, test, type Locator, type Page } from '@playwright/test';
import { SITE_TEMPLATES } from '../lib/templates';
import { clientIp } from './helpers';

/** UDF_EDITOR.md §11 — site görünümü (madde 1-9). */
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

/** Şerit düğmesi ve açılır menü tetikleyicileri. */
const MENU_TRIGGERS =
  '.uyap-ribbon [aria-haspopup], .uyap-ribbon .uyap-color-arrow';
const MENUS =
  '.uyap-ribbon :is(.uyap-menu, .uyap-fontpicker-popover, .uyap-size-popover, .uyap-color-menu)';

async function openEditor(page: Page, width: number, height = 900): Promise<void> {
  await page.setViewportSize({ width, height });
  await page.goto('/');
  await page.getByRole('button', { name: 'Yeni Belge' }).click();
  await expect(page.locator('.uyap-editor-content')).toBeVisible();
}

/** Şeritte editör kutusunun dışında kalan ya da üstü örtülü araçlar. */
async function unreachableTools(page: Page): Promise<string[]> {
  return page.locator('.uyap-ribbon').evaluate((ribbon) => {
    const editor = ribbon.closest('.uyap-editor')!.getBoundingClientRect();
    ribbon.scrollIntoView({ block: 'center', behavior: 'instant' });
    return Array.from(ribbon.querySelectorAll<HTMLElement>('button, select'))
      .filter((tool) => tool.getClientRects().length > 0)
      .filter((tool) => {
        const rect = tool.getBoundingClientRect();
        if (rect.left < editor.left - 1 || rect.right > editor.right + 1) return true;
        const hit = document.elementFromPoint(
          rect.left + rect.width / 2,
          rect.top + rect.height / 2,
        );
        return !hit || !(tool.contains(hit) || hit.contains(tool));
      })
      .map((tool) => tool.getAttribute('aria-label') || tool.title || tool.className);
  });
}

async function eachMenu(
  page: Page,
  check: (menu: Locator, name: string) => Promise<void>,
): Promise<number> {
  const triggers = page.locator(MENU_TRIGGERS);
  const count = await triggers.count();
  for (let index = 0; index < count; index += 1) {
    const trigger = triggers.nth(index);
    const name = (await trigger.getAttribute('aria-label')) ?? `menü ${index + 1}`;
    await trigger.click();
    const menu = page.locator(MENUS);
    await expect(menu, name).toHaveCount(1);
    await check(menu, name);
    await trigger.click();
    await expect(menu, name).toHaveCount(0);
  }
  return count;
}

for (const width of [320, 360, 390, 414, 700, 768]) {
  test(`dar ekran ${width}px: şeritteki her araç ulaşılır, menüler ekranda kalır`, async ({
    page,
  }) => {
    await openEditor(page, width, 844);
    expect(await unreachableTools(page)).toEqual([]);

    const opened = await eachMenu(page, async (menu, name) => {
      const box = (await menu.boundingBox())!;
      expect(box.x, `${name} sol kenar`).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width, `${name} sağ kenar`).toBeLessThanOrEqual(width);
    });
    expect(opened).toBeGreaterThanOrEqual(8);

    const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(scrollWidth).toBeLessThanOrEqual(width);
  });
}

for (const width of [870, 960, 1024, 1100, 1366, 1440, 1920]) {
  test(`geniş ekran ${width}px: kaydırınca şerit üst menünün altında durur`, async ({
    page,
  }) => {
    await openEditor(page, width, 768);
    expect(await unreachableTools(page)).toEqual([]);
    await page.evaluate(() => window.scrollTo({ top: 600, behavior: 'instant' }));

    const header = (await page.locator('.site-header').boundingBox())!;
    const ribbon = (await page.locator('.uyap-ribbon').boundingBox())!;
    expect(Math.abs(ribbon.y - (header.y + header.height))).toBeLessThanOrEqual(1);

    // Açılan menü belgenin ve cetvelin üstünde durur.
    await eachMenu(page, async (menu, name) => {
      const box = (await menu.boundingBox())!;
      expect(box.x, `${name} sol kenar`).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width, `${name} sağ kenar`).toBeLessThanOrEqual(width);
      // Dört köşesi de görünür: editör kutusu ya da belge menüyü kesmez.
      const onTop = await menu.evaluate((node) => {
        const rect = node.getBoundingClientRect();
        const bottom = Math.min(rect.bottom, window.innerHeight) - 10;
        return [rect.left + 10, rect.right - 10].every((x) =>
          [rect.top + 10, bottom].every((y) =>
            node.contains(document.elementFromPoint(x, y)),
          ),
        );
      });
      expect(onTop, name).toBe(true);
    });
  });
}

test('telefonda şerit sayfayla birlikte kayar', async ({ page }) => {
  await openEditor(page, 390, 700);
  await page.evaluate(() => window.scrollTo({ top: 900, behavior: 'instant' }));
  const ribbon = (await page.locator('.uyap-ribbon').boundingBox())!;
  expect(ribbon.y + ribbon.height).toBeLessThan(0);
});

test.describe('sistem koyu temada', () => {
  test.use({ colorScheme: 'dark' });

  test('tercih yokken editör de koyu açılır', async ({ page }) => {
    await openEditor(page, 1366);
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect(page.locator('.uyap-ribbon')).toHaveCSS(
      'background-color',
      'rgb(24, 24, 27)',
    );
    // Sistem teması tercih olarak saklanmaz.
    expect(await page.evaluate(() => localStorage.getItem('saru:theme'))).toBeNull();
  });

  test('elle seçilen açık tema korunur', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('saru:theme', 'light'));
    await openEditor(page, 1366);
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await expect(page.locator('.uyap-ribbon')).toHaveCSS(
      'background-color',
      'rgb(255, 255, 255)',
    );
  });

  test('sayfa açıkken sistem teması değişirse tercih yoksa uyar', async ({ page }) => {
    await openEditor(page, 1366);
    await page.emulateMedia({ colorScheme: 'light' });
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  });
});

test('UDF indir ana işlem rengindedir', async ({ page }) => {
  await openEditor(page, 1366);
  const button = page.getByRole('button', { name: /UDF indir/ });
  await expect(button).toHaveCSS('background-color', 'rgb(11, 127, 127)');
  await expect(button).toHaveCSS('color', 'rgb(255, 255, 255)');
});

test('telefonda işlem düğmeleri iki eşit sütundadır', async ({ page }) => {
  await openEditor(page, 390, 844);
  const boxes = await page
    .locator('.uyap-actions .udf-btn')
    .evaluateAll((nodes) =>
      nodes.map((node) => {
        const rect = node.getBoundingClientRect();
        return { x: Math.round(rect.x), width: Math.round(rect.width) };
      }),
    );
  expect(boxes.length).toBeGreaterThanOrEqual(5);
  expect(new Set(boxes.map((box) => box.x)).size).toBe(2);
  const widths = boxes.map((box) => box.width);
  expect(Math.max(...widths) - Math.min(...widths)).toBeLessThanOrEqual(1);
});

for (const { type } of SITE_TEMPLATES) {
  for (const width of [390, 1366]) {
    test(`şablon formu hizalı: ${type} ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`/sablonlar/${type}`);
      const fields = await page
        .locator('.template-form .udf-field')
        .evaluateAll((nodes) =>
          nodes.map((node) => {
            const control = node.querySelector('input, select')!.getBoundingClientRect();
            return {
              top: Math.round(node.getBoundingClientRect().top),
              controlTop: Math.round(control.top),
              height: Math.round(control.height),
              right: control.right,
            };
          }),
        );
      expect(fields.length).toBeGreaterThan(0);
      for (const field of fields) {
        expect(field.height).toBe(38);
        expect(field.right).toBeLessThanOrEqual(width);
        // Aynı satırdaki etiketler ve kutular aynı hizada.
        for (const other of fields) {
          if (Math.abs(other.controlTop - field.controlTop) > 37) continue;
          expect(other.controlTop).toBe(field.controlTop);
          expect(other.top).toBe(field.top);
        }
      }
      if (width === 390) {
        const form = (await page.locator('.template-form').boundingBox())!;
        const button = (await page
          .getByRole('button', { name: 'Belgeyi hazırla' })
          .boundingBox())!;
        expect(button.width).toBeGreaterThan(form.width - 40);
      }
    });
  }
}

test('seçim kutularının oku her sayfada aynıdır', async ({ page }) => {
  const arrows: string[] = [];
  for (const path of ['/sablonlar/son-tutanak', '/convert']) {
    await page.goto(path);
    const select = page.locator('.udf-select').first();
    await expect(select).toHaveCSS('appearance', 'none');
    await expect(select).toHaveCSS('height', '38px');
    arrows.push(
      await select.evaluate((node) => getComputedStyle(node).backgroundImage),
    );
  }
  expect(arrows[0]).toContain('svg');
  expect(arrows[1]).toBe(arrows[0]);
});

test('reklam yokken yazı ve çerçeve görünmez, yeri korunur', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await expect(page.getByText('Reklam alanı')).toHaveCount(0);
  for (const slot of await page.locator('.ad-rail .ad-slot').all()) {
    await expect(slot).toHaveCSS('border-top-color', 'rgba(0, 0, 0, 0)');
    await expect(slot).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    expect((await slot.boundingBox())!.height).toBeGreaterThanOrEqual(600);
  }
});

test('şerit tek çerçevelidir; stil adı ve cetvel rakamları kesilmez', async ({
  page,
}) => {
  await openEditor(page, 1366);
  const ribbon = page.locator('.uyap-ribbon');
  await expect(ribbon).toHaveCSS('border-top-width', '0px');
  await expect(ribbon).toHaveCSS('border-left-width', '0px');
  const editorBox = (await page.locator('.uyap-editor').boundingBox())!;
  expect((await ribbon.boundingBox())!.y - editorBox.y).toBeLessThanOrEqual(2);

  const block = await page.locator('.uyap-block-select').evaluate((node) => {
    const select = node as HTMLSelectElement;
    const style = getComputedStyle(select);
    const context = document.createElement('canvas').getContext('2d')!;
    context.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    const text = context.measureText(select.selectedOptions[0].text).width;
    return { text, box: select.clientWidth };
  });
  expect(block.box).toBeGreaterThanOrEqual(block.text + 24);

  // Rakamın tamamı cetvel çubuğunun içinde.
  const digits = await page.locator('.uyap-ruler-track').evaluate((track) => {
    const bounds = track.getBoundingClientRect();
    return Array.from(track.querySelectorAll('.uyap-ruler-tick'))
      .filter((tick) => tick.textContent?.trim())
      .map((tick) => {
        const range = document.createRange();
        range.selectNodeContents(tick);
        const rect = range.getBoundingClientRect();
        return rect.top >= bounds.top && rect.bottom <= bounds.bottom;
      });
  });
  expect(digits.length).toBeGreaterThan(10);
  expect(digits.every(Boolean)).toBe(true);
});

/**
 * UDF_EDITOR.md §12 — sekmeden sonraki yazının paragraf başına uzaklığı (pt),
 * sayfanın ekrandaki küçültme oranından arındırılmış; durağa oturmayan satırları
 * (durağı geçen uzun etiketler dahil) döndürür.
 */
async function tabDrift(page: Page): Promise<string[]> {
  return page.locator('.uyap-canvas').evaluate((canvas) => {
    const scale = canvas.getBoundingClientRect().width / (canvas as HTMLElement).offsetWidth;
    return Array.from(canvas.querySelectorAll<HTMLElement>('[data-tab-stops]')).flatMap(
      (paragraph) => {
        const tab = paragraph.querySelector('.udf-tab');
        if (!tab) return [];
        const left =
          paragraph.getBoundingClientRect().left / scale +
          parseFloat(getComputedStyle(paragraph).paddingLeft);
        const rect = tab.getBoundingClientRect();
        const start = (rect.left / scale - left) * 0.75;
        const end = (rect.right / scale - left) * 0.75;
        const stops = paragraph.dataset.tabStops!.split(/[\s,]+/).map(parseFloat);
        const target = stops.find((stop) => stop > start + 0.5);
        return target !== undefined && Math.abs(end - target) <= 1
          ? []
          : [`${paragraph.textContent!.trim().slice(0, 40)} → ${end.toFixed(1)}pt`];
      },
    );
  });
}

async function openTemplate(page: Page, type: string, width: number): Promise<void> {
  await page.setViewportSize({ width, height: 900 });
  await page.goto(`/sablonlar/${type}`);
  const caseType = page.getByLabel('Dosya türü');
  if (await caseType.count()) await caseType.selectOption({ index: 1 });
  await page.getByRole('button', { name: 'Belgeyi hazırla' }).click();
  await expect(page.locator('.uyap-editor-content .udf-tab').first()).toBeVisible();
  await editOnce(page);
}

/** Sekmeler her düzenlemede yeniden ölçülür; sayfa sığdırıldıktan sonra bir harf yazar. */
async function editOnce(page: Page): Promise<void> {
  await expect(page.locator('.uyap-fit')).toHaveAttribute('style', /height/);
  await page.locator('.uyap-editor-content p').first().click();
  await page.keyboard.press('End');
  await page.keyboard.type('.');
}

for (const width of [390, 768, 1920]) {
  for (const { type } of SITE_TEMPLATES) {
    test(`iki noktalar ${width}px pencerede durağında: ${type}`, async ({ page }) => {
      await openTemplate(page, type, width);
      await expect.poll(() => tabDrift(page)).toEqual([]);
    });
  }
}

test('telefon genişliğinde açılan belge büyütülünce hiza ve sayfa sayısı aynı kalır', async ({
  page,
}) => {
  const pages = page.locator('.uyap-editor-content section[data-page]');
  const height = () =>
    page
      .locator('.uyap-editor-content [data-tab-stops]')
      .evaluateAll((rows) => rows.reduce((sum, row) => sum + (row as HTMLElement).offsetHeight, 0));

  await openTemplate(page, 'son-tutanak', 1920);
  await expect.poll(() => tabDrift(page)).toEqual([]);
  const wide = { pages: await pages.count(), height: await height() };

  await openTemplate(page, 'son-tutanak', 390);
  await expect.poll(() => tabDrift(page)).toEqual([]);
  expect({ pages: await pages.count(), height: await height() }).toEqual(wide);

  await page.setViewportSize({ width: 1920, height: 900 });
  await expect.poll(() => tabDrift(page)).toEqual([]);
  expect({ pages: await pages.count(), height: await height() }).toEqual(wide);
});
