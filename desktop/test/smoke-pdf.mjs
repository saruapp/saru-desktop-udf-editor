/**
 * Paketlenmiş uygulamada UDF ve HTML → PDF: uygulamanın kendi Chromium'u kullanılır,
 * bilgisayardaki Chrome/Edge'e gidilmez (tarayıcı yolu bilerek bozuk verilir).
 *
 *   node desktop/test/smoke-pdf.mjs <uygulama yolu> [çıktı.pdf]
 */
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

const siteRequire = createRequire(new URL('../../package.json', import.meta.url));
const { _electron } = siteRequire('@playwright/test');
const { htmlToUdfBytes } = siteRequire('js-udf-tools/browser');

const dir = mkdtempSync(join(tmpdir(), 'saru-pdf-'));
const app = await _electron.launch({
  executablePath: resolve(process.argv[2] ?? ''),
  args: [...(process.getuid?.() === 0 ? ['--no-sandbox'] : []), `--user-data-dir=${join(dir, 'profil')}`],
  env: { ...process.env, PUPPETEER_EXECUTABLE_PATH: join(dir, 'tarayici-yok') },
  timeout: 90_000,
});

try {
  const page = await app.firstWindow({ timeout: 90_000 });
  await page.waitForLoadState();
  const { origin } = new URL(page.url());

  const convert = async (body) => {
    const created = await fetch(`${origin}/api/jobs`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ format: 'pdf', ...body }),
    });
    assert.equal(created.status, 202);
    const { jobId } = await created.json();
    for (let i = 0; i < 240; i += 1) {
      const job = await (await fetch(`${origin}/api/jobs/${jobId}`)).json();
      assert.ok(!job.error, `PDF: ${job.error}`);
      const result = await fetch(`${origin}/api/jobs/${jobId}/result`);
      if (result.ok) return Buffer.from(await result.arrayBuffer());
      await sleep(250);
    }
    throw new Error('PDF zaman aşımı');
  };

  const text = '<p>Deneme belgesi ğüşıöç</p>';
  const udf = Buffer.from(await htmlToUdfBytes(text)).toString('base64');
  // 1,5 MB'lık belge: içerik adres çubuğu sınırına takılmadan aktarılmalı.
  const long = `<p>${'Uzun belge satırı '.repeat(20)}</p>`.repeat(4_000);
  const [fromUdf, fromHtml, fromLong] = await Promise.all([
    convert({ udf }),
    convert({ html: text }),
    convert({ html: long }),
  ]);
  for (const pdf of [fromUdf, fromHtml, fromLong]) {
    assert.equal(pdf.subarray(0, 5).toString(), '%PDF-');
    // A4: 595 x 842 pt
    assert.match(pdf.toString('latin1'), /\/MediaBox \[0 0 59[45](\.\d+)? 84[12](\.\d+)?\]/);
  }
  assert.ok(fromLong.length > fromUdf.length * 5, 'uzun belge kısaldı');
  assert.equal(
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length),
    1,
    'yazdırma penceresi açık kaldı',
  );
  if (process.argv[3]) writeFileSync(process.argv[3], fromUdf);
  console.log('[smoke-pdf] PDF uygulamanın kendi Chromium’uyla üretildi');
} finally {
  await app.close();
  rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 });
}
