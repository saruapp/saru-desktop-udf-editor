import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import JSZip from 'jszip';
import { PDFDocument, StandardFonts } from 'pdf-lib';

/**
 * Masaüstü uygulamasının yasal metinleri ve internetsiz çalışması
 * (docs/UDF_EDITOR.md §13).
 *
 * Masaüstü derlemesi ayrı bir sunucu ister; ortak web koşusunda çalışmaz:
 *
 *   npm --prefix desktop run dev   # bir kez: public/vendor dosyalarını koyar
 *   NEXT_PUBLIC_IS_DESKTOP=1 \
 *   NEXT_PUBLIC_UMAMI_SCRIPT_URL=https://analytics.example/script.js \
 *   NEXT_PUBLIC_UMAMI_WEBSITE_ID=test npx next dev -p 3101
 *   UDF_DESKTOP_APP_URL=http://localhost:3101 npx playwright test desktop-legal
 *
 * Umami değişkenleri bilerek verilir: tanımlıyken de betik yüklenmemelidir.
 */
const DESKTOP_URL = process.env.UDF_DESKTOP_APP_URL;

test.skip(!DESKTOP_URL, 'UDF_DESKTOP_APP_URL yok: masaüstü derlemesi çalışmıyor.');
test.use({ baseURL: DESKTOP_URL });

/** Yalnız web sitesinde doğru olan ifadeler. */
const WEB_ONLY = /AdSense|Umami|Çerez tercihleri|çerez paneli|sunucumuz|sunucu kayıtları|editor\.saruapp\.tech/i;

test('Gizlilik: masaüstünün davranışını anlatır, web ifadeleri geçmez', async ({ page }) => {
  await page.goto('/gizlilik');
  const main = page.locator('main');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Gizlilik Politikası');
  await expect(main).toContainText(/(Windows|Linux) masaüstü uygulaması/);
  await expect(main).toContainText('Çerez, reklam ve kullanım istatistiği içermez');
  await expect(main).toContainText('tamamı bilgisayarınızda yapılır');
  await expect(main).toContainText('PIN kaydedilmez');
  await expect(main).toContainText('Uygulama kendiliğinden internete bağlanmaz');
  await expect(main).not.toContainText(/jsDelivr|Google/);
  await expect(main.locator('a[href="/kvkk"]')).toBeVisible();
  await expect(main.locator('a[href="mailto:destek@saruapp.tech"]')).toBeVisible();
  await expect(main).not.toContainText(WEB_ONLY);
});

test('KVKK: veri sorumlusu, yazışma verisi ve haklar; web ifadeleri geçmez', async ({ page }) => {
  await page.goto('/kvkk');
  const doc = page.locator('.legal-doc');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('KVKK Aydınlatma Metni');
  await expect(doc).toContainText('İlteriş Kutluğ Kağan Yücel');
  await expect(doc).toContainText('Çankaya/Ankara');
  await expect(doc).toContainText('uygulama üzerinden sizden kişisel veri toplamayız');
  await expect(doc).toContainText('KVKK m.5/2-f');
  await expect(doc).toContainText('KVKK m.11');
  await expect(doc).toContainText('en geç 30 gün');
  await expect(doc).not.toContainText(/çerez|reklam/i);
  await expect(doc).not.toContainText(WEB_ONLY);
});

test('sayfa açıklamaları da reklam ve çerezden söz etmez', async ({ page }) => {
  for (const path of ['/gizlilik', '/kvkk']) {
    await page.goto(path);
    const description = page.locator('meta[name="description"]');
    await expect(description).toHaveAttribute('content', /masaüstü/i);
    await expect(description).not.toHaveAttribute('content', /çerez|AdSense/i);
  }
});

test('Sıkça Sorulan Sorular: reklam, sunucu ve ayrı köprü anlatılmaz', async ({ page }) => {
  await page.goto('/');
  const faq = page.locator('.faq-list');
  await expect(faq.locator('.faq-item')).toHaveCount(7);
  await expect(faq).toContainText('Hayır. Bütün işlemler bilgisayarınızda yapılır');
  await expect(faq).not.toContainText(/reklam|sunucuda|Köprüsü/i);
});

test('çerez paneli, çerez düğmesi ve Umami betiği yoktur; alt menü bağlantıları kalır', async ({
  page,
}) => {
  await page.goto('/');
  const footer = page.locator('.site-footer');
  await expect(footer.locator('a[href="/kvkk"]')).toBeVisible();
  await expect(footer.locator('a[href="/gizlilik"]')).toBeVisible();
  await expect(footer).not.toContainText('tarayıcı');
  // Tema düğmesinin çalışması istemci kodunun bağlandığını gösterir.
  const before = await page.locator('html').getAttribute('data-theme');
  await expect(async () => {
    await page.getByRole('button', { name: 'Açık/koyu temayı değiştir' }).click();
    expect(await page.locator('html').getAttribute('data-theme')).not.toBe(before);
  }).toPass();
  await expect(page.getByRole('region', { name: 'Çerez onayı' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Çerez tercihleri' })).toHaveCount(0);
  await expect(page.locator('script[data-saru-umami]')).toHaveCount(0);
});

test('Dönüştürücü: sunucudan söz etmez', async ({ page }) => {
  await page.goto('/convert');
  const about = page.getByLabel('Dönüştürücü hakkında');
  await expect(about).toContainText('Bütün dönüşümler bilgisayarınızda yapılır');
  await expect(about).not.toContainText(/sunucu/i);
});

/** Yerel adres dışındaki bütün istekleri keser ve kaydeder. */
async function blockInternet(page: Page): Promise<string[]> {
  const outside: string[] = [];
  const local = new URL(DESKTOP_URL!).host;
  await page.context().route(
    (url) => /^(https?|wss?):$/.test(url.protocol) && url.host !== local,
    (route) => {
      outside.push(route.request().url());
      return route.abort();
    },
  );
  return outside;
}

async function convertPdf(page: Page, pdf: Uint8Array, ocr: boolean): Promise<string> {
  await page.goto('/convert');
  await page.getByLabel('Kaynak').selectOption('pdf');
  await page.getByLabel('PDF dosyaları seç').setInputFiles({
    name: 'belge.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from(pdf),
  });
  if (ocr) await page.getByRole('checkbox', { name: /OCR/ }).check();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Dönüştür ve indir' }).click();
  const zip = await JSZip.loadAsync(await readFile((await (await download).path())!));
  return zip.file('content.xml')!.async('string');
}

test('PDF → UDF internete çıkmadan çalışır', async ({ page }) => {
  const outside = await blockInternet(page);
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.TimesRoman);
  pdf.addPage([595, 842]).drawText('Yerel metin denemesi', { x: 60, y: 760, size: 14, font });
  expect(await convertPdf(page, await pdf.save(), false)).toContain('Yerel metin denemesi');
  expect(outside).toEqual([]);
});

test('Taranmış PDF (OCR) internete çıkmadan Türkçe okunur', async ({ page }) => {
  const outside = await blockInternet(page);
  await page.setContent(
    '<div id="tarama" style="width:900px;padding:40px;background:#fff;color:#000;font:40px serif">Arabuluculuk görüşmesi yapıldı</div>',
  );
  const png = await page.locator('#tarama').screenshot();
  const pdf = await PDFDocument.create();
  pdf.addPage([595, 842]).drawImage(await pdf.embedPng(png), { x: 40, y: 650, width: 515, height: 70 });
  expect(await convertPdf(page, await pdf.save(), true)).toMatch(/Arabuluculuk görüşmesi yapıldı/);
  expect(outside).toEqual([]);
});

test('E-İmza sayfası: ayrı köprü kurdurmaz, uygulamadaki imza akışını anlatır', async ({ page }) => {
  await page.goto('/e-imza');
  const main = page.locator('main');
  await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
  await expect(main).toContainText('Ayrı bir program kurmanız gerekmez');
  await expect(main).toContainText('Sertifikayla imzala');
  await expect(main).toContainText('-imzali.udf');
  await expect(main.locator('.eimza-step')).toHaveCount(4);
  await expect(main.locator('.faq-item')).toHaveCount(4);
  await expect(main.getByRole('link', { name: 'Kart sürücüsünü kur' })).toHaveAttribute(
    'href',
    /(kamusm|akiskart)\.bilgem\.tubitak\.gov\.tr/,
  );
  await expect(main).not.toContainText(/köprü|yardımcı|GitHub|tarayıcı|macOS|Linux|127\.0\.0\.1/i);
  await expect(main.locator('a[href*="saru-eimza"]')).toHaveCount(0);
  await expect(page.locator('meta[name="description"]')).not.toHaveAttribute('content', /köprü/i);
  for (const script of await page.locator('script[type="application/ld+json"]').allTextContents()) {
    expect(script).not.toMatch(/köprü/i);
  }
});
