import { expect, test } from '@playwright/test';
import {
  clientIp,
  createJob,
  getJob,
  makeUdfBase64,
  startBlockerJob,
  waitForJob,
} from './helpers';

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

test('iş kuyruğu API: doğrulama, SSE, sonuç ve 404', async ({ request }) => {
  const empty = await request.post('/api/jobs', {
    data: { format: 'docx' },
    headers: { 'x-forwarded-for': clientIp() },
  });
  expect(empty.status()).toBe(400);
  const badFormat = await request.post('/api/jobs', {
    data: { format: 'xyz', html: '<p>x</p>' },
    headers: { 'x-forwarded-for': clientIp() },
  });
  expect(badFormat.status()).toBe(400);
  const badBatch = await request.post('/api/jobs', {
    data: { format: 'pdf', items: [] },
    headers: { 'x-forwarded-for': clientIp() },
  });
  expect(badBatch.status()).toBe(400);

  expect((await request.get('/api/jobs/yok-boyle-is')).status()).toBe(404);
  expect((await request.delete('/api/jobs/yok-boyle-is')).status()).toBe(404);
  expect((await request.get('/api/jobs/yok-boyle-is/result')).status()).toBe(404);

  const jobId = await createJob(request, {
    format: 'docx',
    html: '<p>SSE testi</p>',
  });
  const events = await request.get(`/api/jobs/${jobId}/events`);
  expect(events.status()).toBe(200);
  expect(events.headers()['content-type']).toContain('text/event-stream');
  const text = await events.text();
  expect(text).toContain('event: state');
  expect(text).toContain('event: done');

  const state = await getJob(request, jobId);
  expect(state.status).toBe('done');
  expect(state.result?.fileName).toBe('belge.docx');

  const result = await request.get(`/api/jobs/${jobId}/result`);
  expect(result.status()).toBe(200);
  expect(result.headers()['content-disposition']).toContain('belge.docx');
  expect((await result.body()).byteLength).toBeGreaterThan(0);
});

test('kuyruk: eşzamanlılık 1, sıra/önündeki, iptal ve 409', async ({
  request,
}) => {
  const blocker = await startBlockerJob(request, 5);
  const job2 = await createJob(request, {
    format: 'docx',
    html: '<p>ikinci</p>',
  });
  const job3 = await createJob(request, {
    format: 'docx',
    html: '<p>üçüncü</p>',
  });

  const state2 = await getJob(request, job2);
  const state3 = await getJob(request, job3);
  expect(state2.status).toBe('queued');
  expect(state2.position).toBe(1);
  expect(state2.ahead).toBe(0);
  expect(state3.status).toBe('queued');
  expect(state3.position).toBe(2);
  expect(state3.ahead).toBe(1);

  // Kuyruktaki iş iptal edilir; çalışan iptal edilemez (409).
  const cancelled = await request.delete(`/api/jobs/${job3}`);
  expect(cancelled.status()).toBe(200);
  const cancelledState = (await cancelled.json()) as { status: string };
  expect(cancelledState.status).toBe('cancelled');
  expect((await request.delete(`/api/jobs/${job3}`)).status()).toBe(409);
  expect((await request.delete(`/api/jobs/${blocker}`)).status()).toBe(409);

  // Kalan kuyruk işi sıraya gelir ve tamamlanır.
  const blockerState = await waitForJob(request, blocker);
  expect(blockerState.status).toBe('done');
  const job2State = await waitForJob(request, job2);
  expect(job2State.status).toBe('done');
  const result = await request.get(`/api/jobs/${job2}/result`);
  expect(result.status()).toBe(200);
  expect((await result.body()).byteLength).toBeGreaterThan(0);
});

test('kuyruk: ?force=1 çalışan işi de iptal eder, sıradaki iş devam eder', async ({
  request,
}) => {
  const blocker = await startBlockerJob(request, 5);
  const next = await createJob(request, {
    format: 'docx',
    html: '<p>sıradaki iş</p>',
  });
  expect((await getJob(request, next)).status).toBe('queued');

  const cancelled = await request.delete(`/api/jobs/${blocker}?force=1`);
  expect(cancelled.status()).toBe(200);
  const body = (await cancelled.json()) as { status: string };
  expect(body.status).toBe('cancelled');

  const nextState = await waitForJob(request, next);
  expect(nextState.status).toBe('done');
  const blockerState = await getJob(request, blocker);
  expect(blockerState.status).toBe('cancelled');
});

test('kuyruk dolu: 9. iş 429 döner, mevcut işler etkilenmez', async ({
  request,
}) => {
  const blocker = await startBlockerJob(request, 6);
  const queuedIds: string[] = [];
  for (let index = 0; index < 8; index += 1) {
    queuedIds.push(
      await createJob(request, {
        format: 'udf',
        html: `<p>dolu ${index}</p>`,
      }),
    );
  }
  const full = await request.post('/api/jobs', {
    data: { format: 'udf', html: '<p>fazla</p>' },
    headers: { 'x-forwarded-for': clientIp() },
  });
  expect(full.status()).toBe(429);
  const fullBody = (await full.json()) as { error?: string };
  expect(fullBody.error).toContain('dolu');

  for (const id of queuedIds) {
    expect((await request.delete(`/api/jobs/${id}`)).status()).toBe(200);
  }
  const blockerState = await waitForJob(request, blocker);
  expect(blockerState.status).toBe('done');
});

test('kuyruk: batch limiti UDF_BATCH_MAX_ITEMS (varsayılan 10) aşımı 400', async ({
  request,
}) => {
  const udf = await makeUdfBase64(request);
  const response = await request.post('/api/jobs', {
    headers: { 'x-forwarded-for': clientIp() },
    data: {
      format: 'udf',
      items: Array.from({ length: 11 }, (_, index) => ({
        name: `belge-${index + 1}.udf`,
        udf,
      })),
    },
  });
  expect(response.status()).toBe(400);
  const body = (await response.json()) as { error?: string };
  expect(body.error).toContain('1–10');
});

test('dönüştürücü UI: kuyrukta bekleme ekranı, sıra, kilit, iptal ve Kapat', async ({
  page,
  request,
}) => {
  const udf = await makeUdfBase64(request, '<p>İptal edilecek belge</p>');
  await page.goto('/convert');
  await page.getByLabel('UDF dosyaları seç').setInputFiles({
    name: 'bekleyen.udf',
    mimeType: 'application/udf',
    buffer: Buffer.from(udf, 'base64'),
  });
  await page.getByLabel('Hedef format').selectOption('pdf');

  const blocker = await startBlockerJob(request, 5);
  await page
    .getByRole('button', { name: /Dönüştür ve indir|ZIP olarak indir/ })
    .click();

  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect(
    dialog.getByRole('heading', { name: 'Kuyrukta' }),
  ).toBeVisible();
  await expect(dialog).toContainText(/Sıra #\d+ · Önünüzde \d+ iş/);

  // Form kontrolleri ve dosya seçimi kilitli.
  await expect(page.locator('.convert-form select').first()).toBeDisabled();
  await expect(
    page.getByRole('button', { name: /UDF Dosyaları Seç|PDF Dosyaları Seç/ }),
  ).toBeDisabled();

  await dialog.getByRole('button', { name: 'İptal Et' }).click();
  await expect(
    dialog.getByRole('heading', { name: 'İptal edildi' }),
  ).toBeVisible({ timeout: 15_000 });
  await expect(dialog.getByRole('button', { name: 'Kapat' })).toBeVisible();
  await dialog.getByRole('button', { name: 'Kapat' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.locator('.convert-form select').first()).toBeEnabled();

  const blockerState = await waitForJob(request, blocker);
  expect(blockerState.status).toBe('done');
});

test('dönüştürücü UI: kuyrukta bekleyen iş sayfa kapanınca iptal edilir', async ({
  page,
  request,
}) => {
  const udf = await makeUdfBase64(request, '<p>Terk edilen belge</p>');
  await page.goto('/convert');
  await page.getByLabel('UDF dosyaları seç').setInputFiles({
    name: 'terk-edilen.udf',
    mimeType: 'application/udf',
    buffer: Buffer.from(udf, 'base64'),
  });
  await page.getByLabel('Hedef format').selectOption('pdf');

  const blocker = await startBlockerJob(request, 5);
  const jobResponse = page.waitForResponse(
    (response) =>
      response.url().endsWith('/api/jobs') &&
      response.request().method() === 'POST',
  );
  await page
    .getByRole('button', { name: /Dönüştür ve indir|ZIP olarak indir/ })
    .click();
  const response = await jobResponse;
  expect(response.status()).toBe(202);
  const { jobId } = (await response.json()) as { jobId: string };

  const dialog = page.getByRole('dialog');
  await expect(
    dialog.getByRole('heading', { name: 'Kuyrukta' }),
  ).toBeVisible();

  // beforeunload uyarısını kabul edip sayfadan ayrıl.
  page.once('dialog', (dialogEvent) => void dialogEvent.accept());
  await page.goto('about:blank');

  const state = await waitForJob(request, jobId, 15_000);
  expect(state.status).toBe('cancelled');

  const blockerState = await waitForJob(request, blocker);
  expect(blockerState.status).toBe('done');
});

test('dönüştürücü UI: bekleme ekranı ilerleme gösterir ve Tamamlandı ile kapanır', async ({
  page,
  request,
}) => {
  const udf = await makeUdfBase64(request, '<p>Bekleme ekranı</p>');
  await page.goto('/convert');
  await page.getByLabel('UDF dosyaları seç').setInputFiles({
    name: 'tek-belge.udf',
    mimeType: 'application/udf',
    buffer: Buffer.from(udf, 'base64'),
  });
  await page.getByLabel('Hedef format').selectOption('pdf');

  const downloadPromise = page.waitForEvent('download');
  await page
    .getByRole('button', { name: /Dönüştür ve indir|ZIP olarak indir/ })
    .click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe('tek-belge.pdf');
  await expect(
    dialog.getByRole('heading', { name: 'Tamamlandı' }),
  ).toBeVisible();
  await dialog.getByRole('button', { name: 'Kapat' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('editör DOCX indirme kuyruğu bekler ve iptal edilebilir', async ({
  page,
  request,
}) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Yeni Belge' }).click();
  const editor = page.locator('.uyap-editor-content');
  await expect(editor).toBeVisible();
  await editor.click();
  await page.keyboard.type('Kuyruk DOCX');
  const docxButton = page.getByRole('button', { name: /DOCX indir/ });
  await expect(docxButton).toBeVisible();

  const blocker = await startBlockerJob(request, 5);
  await docxButton.click();

  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect(
    dialog.getByRole('heading', { name: 'Kuyrukta' }),
  ).toBeVisible();
  await dialog.getByRole('button', { name: 'İptal Et' }).click();
  await expect(
    dialog.getByRole('heading', { name: 'İptal edildi' }),
  ).toBeVisible({ timeout: 15_000 });
  await dialog.getByRole('button', { name: 'Kapat' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  const blockerState = await waitForJob(request, blocker);
  expect(blockerState.status).toBe('done');
});

test('editör DOCX indirme tamamlanınca Tamamlandı ve Kapat gösterir', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Yeni Belge' }).click();
  const editor = page.locator('.uyap-editor-content');
  await expect(editor).toBeVisible();
  await editor.click();
  await page.keyboard.type('Tamamlanan DOCX');
  const docxButton = page.getByRole('button', { name: /DOCX indir/ });
  await expect(docxButton).toBeVisible();

  const downloadPromise = page.waitForEvent('download');
  await docxButton.click();

  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe('Belge.docx');
  await expect(
    dialog.getByRole('heading', { name: 'Tamamlandı' }),
  ).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Kapat' })).toBeVisible();
  await dialog.getByRole('button', { name: 'Kapat' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('PDF→UDF: Web Worker yoksa ana-thread fallback aynı sonucu verir', async ({
  page,
}) => {
  const { PDFDocument, StandardFonts } = await import('pdf-lib');
  const document = await PDFDocument.create();
  const font = await document.embedFont(StandardFonts.Helvetica);
  const pdfPage = document.addPage([595, 842]);
  pdfPage.drawText('Fallback UDF', { x: 50, y: 780, size: 12, font });
  const pdfBytes = Buffer.from(await document.save());

  await page.addInitScript(() => {
    Object.defineProperty(window, 'Worker', {
      value: undefined,
      configurable: true,
    });
  });
  await page.goto('/convert');
  await page.locator('.convert-form select').first().selectOption('pdf');
  await page.getByLabel('PDF dosyaları seç').setInputFiles({
    name: 'yedek.pdf',
    mimeType: 'application/pdf',
    buffer: pdfBytes,
  });
  const downloadPromise = page.waitForEvent('download');
  await page
    .getByRole('button', { name: /Dönüştür ve indir|ZIP olarak indir/ })
    .click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe('yedek.udf');
  const stream = await download.createReadStream();
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(chunk as Buffer);
  expect(Buffer.concat(chunks).subarray(0, 2).toString()).toBe('PK');
  const dialog = page.getByRole('dialog');
  await expect(
    dialog.getByRole('heading', { name: 'Tamamlandı' }),
  ).toBeVisible();
  await dialog.getByRole('button', { name: 'Kapat' }).click();
});

test('PDF→UDF: toplu dönüşüm Web Worker ile ZIP üretir', async ({ page }) => {
  const { PDFDocument, StandardFonts } = await import('pdf-lib');
  const makePdf = async (text: string) => {
    const document = await PDFDocument.create();
    const font = await document.embedFont(StandardFonts.Helvetica);
    const pdfPage = document.addPage([595, 842]);
    pdfPage.drawText(text, { x: 50, y: 780, size: 12, font });
    return Buffer.from(await document.save());
  };
  await page.goto('/convert');
  await page.locator('.convert-form select').first().selectOption('pdf');
  await page.getByLabel('PDF dosyaları seç').setInputFiles([
    { name: 'Belge A.pdf', mimeType: 'application/pdf', buffer: await makePdf('A') },
    { name: 'Belge B.pdf', mimeType: 'application/pdf', buffer: await makePdf('B') },
  ]);
  const downloadPromise = page.waitForEvent('download');
  await page
    .getByRole('button', { name: /Dönüştür ve indir|ZIP olarak indir/ })
    .click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe('pdf-udf.zip');
  const stream = await download.createReadStream();
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(chunk as Buffer);
  const JSZip = (await import('jszip')).default;
  const zip = await JSZip.loadAsync(Buffer.concat(chunks));
  expect(Object.keys(zip.files).sort()).toEqual(['Belge A.udf', 'Belge B.udf']);
  const dialog = page.getByRole('dialog');
  await expect(
    dialog.getByRole('heading', { name: 'Tamamlandı' }),
  ).toBeVisible();
  await dialog.getByRole('button', { name: 'Kapat' }).click();
});
