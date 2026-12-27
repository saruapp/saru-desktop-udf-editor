/**
 * Paketteki editör sunucusuyla PDF üretimini dener; tarayıcı üst üste iki kez açılır.
 *
 *   node desktop/test/smoke-pdf.mjs <paketteki udf-editor klasörü> <tarayıcı yolu>
 *
 * __COMPAT_LAYER bilerek verilir: Windows bu değişkeni açtığı programlara
 * koyabilir ve Edge o zaman kendini yeniden başlatıp ilk süreci kapatır.
 */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createServer } from 'node:net';
import { join, resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

const [dir, browser] = process.argv.slice(2).map((path) => resolve(path));
assert.ok(existsSync(browser), `Tarayıcı yok: ${browser}`);

const port = await new Promise((done) => {
  const probe = createServer().listen(0, '127.0.0.1', () => {
    const free = probe.address().port;
    probe.close(() => done(free));
  });
});
const url = `http://127.0.0.1:${port}`;
const server = spawn(
  process.execPath,
  [join(dir, 'node_modules/next/dist/bin/next'), 'start', '-p', String(port), '-H', '127.0.0.1'],
  {
    cwd: dir,
    env: {
      ...process.env,
      NODE_ENV: 'production',
      PUPPETEER_EXECUTABLE_PATH: browser,
      UDF_CHROMIUM_IDLE_MS: '500',
      __COMPAT_LAYER: 'DetectorsAppHealth',
    },
    stdio: 'inherit',
  },
);

async function until(read, what) {
  for (let i = 0; i < 240; i += 1) {
    const value = await read().catch(() => null);
    if (value) return value;
    await sleep(250);
  }
  throw new Error(`Zaman aşımı: ${what}`);
}

try {
  await until(async () => (await fetch(url)).ok, 'sunucu');
  for (const round of [1, 2]) {
    const created = await fetch(`${url}/api/jobs`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ format: 'pdf', html: '<p>Deneme belgesi</p>' }),
    });
    assert.equal(created.status, 202);
    const { jobId } = await created.json();
    const result = await until(async () => {
      const response = await fetch(`${url}/api/jobs/${jobId}/result`);
      if (response.ok) return { pdf: Buffer.from(await response.arrayBuffer()) };
      const job = await (await fetch(`${url}/api/jobs/${jobId}`)).json();
      return job.error ? { error: job.error } : null;
    }, 'PDF');
    assert.equal(result.error, undefined, `PDF ${round}: ${result.error}`);
    assert.equal(result.pdf.subarray(0, 5).toString(), '%PDF-');
    // Tarayıcı boşta kapansın; sonraki tur yeniden açar.
    await sleep(3_000);
    assert.equal(server.exitCode, null, 'sunucu kapandı');
  }
  console.log('PDF üretimi çalışıyor');
} finally {
  server.kill();
}
