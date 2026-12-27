import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import JSZip from 'jszip';
import { expect, test } from '@playwright/test';
import { parseUdf, renderUdfHtml } from 'js-udf-tools';
import { clientIp } from './helpers';

const FIXTURE_DIR = join(__dirname, 'fixtures');
const signedUdf = () => readFileSync(join(FIXTURE_DIR, 'signed-sample.udf'));
const signerDer = () => readFileSync(join(FIXTURE_DIR, 'signer.der'));

const LOCAL_BRIDGE = 'http://127.0.0.1:18725';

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

async function stubBridge(page: import('@playwright/test').Page): Promise<void> {
  await page.route(`${LOCAL_BRIDGE}/certificates`, (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      headers: { 'access-control-allow-origin': '*' },
      body: JSON.stringify({
        certificates: [
          {
            id: 'cert-1',
            subject: 'TEST İMZALAYAN',
            serialNumber: '1F8C',
            certificate: signerDer().toString('base64'),
          },
        ],
      }),
    }),
  );
  await page.route(`${LOCAL_BRIDGE}/sign`, (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      headers: { 'access-control-allow-origin': '*' },
      body: JSON.stringify({
        signature: Buffer.alloc(96, 7).toString('base64'),
      }),
    }),
  );
}

test('imzalı UDF açılır: bilgi çubuğu, düzenlemede uyarı, çıktı imzasız', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByLabel('UDF dosyası seç').setInputFiles({
    name: 'imzali.udf',
    mimeType: 'application/udf',
    buffer: signedUdf(),
  });

  const editor = page.locator('.uyap-editor-content');
  await expect(editor).toContainText('TEST İMZA BELGESİ', { timeout: 30_000 });
  await expect(editor).not.toContainText('TEST İMZALAYAN');

  const banner = page.locator('.udf-signature-banner');
  await expect(banner).toBeVisible();
  await expect(banner).toContainText('E-imzalı belge');
  await expect(banner).toContainText('TEST İMZALAYAN');
  await expect(banner).toContainText('Nitelikli');
  await expect(page.locator('.udf-signature-warning')).toHaveCount(0);

  await editor.click();
  await page.keyboard.type(' ek');
  await expect(page.locator('.udf-signature-warning')).toBeVisible();
  await expect(page.locator('.udf-signature-warning')).toContainText(
    'imzayı geçersiz kılar',
  );

  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: /UDF indir/ }).click();
  const file = await download;
  const bytes = readFileSync(await file.path());
  const zip = await JSZip.loadAsync(bytes);
  expect(Object.keys(zip.files).sort()).toEqual(['content.xml']);
  expect(await zip.file('content.xml')!.async('string')).toContain('TEST İMZA');
});

test('İmzala → USB e-imza: tek sertifikada otomatik imzalar, imzalı UDF indirilir', async ({
  page,
}) => {
  await stubBridge(page);

  await page.goto('/');
  await page.getByRole('button', { name: 'Yeni Belge' }).click();
  const editor = page.locator('.uyap-editor-content');
  await editor.click();
  await page.keyboard.type('USB köprüyle imzalanacak belge');

  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'İmzala', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Belgeyi imzala' });
  await expect(dialog).toBeVisible();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/-imzali\.udf$/);
  await expect(dialog).toHaveCount(0);

  const bytes = readFileSync(await file.path());
  const zip = await JSZip.loadAsync(bytes);
  expect(Object.keys(zip.files).sort()).toEqual(['content.xml', 'sign.sgn']);
  const parsed = await parseUdf(new Uint8Array(bytes));
  expect(renderUdfHtml(parsed, { layout: 'flow', showSignature: false })).toContain(
    'USB köprüyle imzalanacak belge',
  );
  expect(parsed.signature?.signers[0]?.commonName).toBe('TEST İMZALAYAN');
});

test('yardımcı kapalıysa (veya kart yoksa) başlat/indir yönlendirmesi gösterilir; tekrar dene ile imzalanır', async ({
  page,
}) => {
  await page.route(`${LOCAL_BRIDGE}/**`, (route) => route.abort());

  await page.goto('/');
  await page.getByRole('button', { name: 'Yeni Belge' }).click();
  const editor = page.locator('.uyap-editor-content');
  await editor.click();
  await page.keyboard.type('Yardımcı kapalıyken imza');

  await page.getByRole('button', { name: 'İmzala', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Belgeyi imzala' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('alert')).toContainText(
    'Yerel imza köprüsüne ulaşılamadı',
  );
  const startLink = dialog.getByRole('link', { name: 'Yardımcıyı başlat' });
  await expect(startLink).toHaveAttribute('href', 'saru-eimza://health');
  const downloadLink = dialog.getByRole('link', { name: 'Yardımcıyı indir' });
  await expect(downloadLink).toHaveAttribute(
    'href',
    /^https:\/\/github\.com\/saruapp\/saru-eimza-bridge\/releases\/latest\/download\/saru-eimza-bridge-linux-x64\.AppImage$/,
  );

  // Yardımcı "açıldı": köprü yanıt vermeye başlayınca Tekrar dene ile imzalar.
  await page.unroute(`${LOCAL_BRIDGE}/**`);
  await stubBridge(page);
  const download = page.waitForEvent('download');
  await dialog.getByRole('button', { name: 'Tekrar dene' }).click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/-imzali\.udf$/);
  const zip = await JSZip.loadAsync(readFileSync(await file.path()));
  expect(Object.keys(zip.files).sort()).toEqual(['content.xml', 'sign.sgn']);
});
