/**
 * Paketlenmiş Linux uygulamasını açıp dener (docs/UDF_EDITOR.md §19.7, AK4 ve AK5):
 * sürüm yazısı, belge yazma ve indirme, PIN penceresinden yazılımsal kartla imza.
 *
 *   xvfb-run -a node desktop/test/smoke-linux.mjs <uygulama yolu>
 */
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { SOFTHSM_MODULE, createSoftCard } from './softhsm.mjs';

const siteRequire = createRequire(new URL('../../package.json', import.meta.url));
const { _electron, expect } = siteRequire('@playwright/test');
const JSZip = siteRequire('jszip');
const { verifyUdfSignature } = siteRequire('js-udf-tools/signature');
const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));

const executablePath = resolve(process.argv[2] ?? '');
const PIN = '123456';
const dir = mkdtempSync(join(tmpdir(), 'saru-smoke-'));
const card = createSoftCard(PIN);

const app = await _electron.launch({
  executablePath,
  // root (container) altında Chromium korumalı alanı çalışmaz.
  args: [...(process.getuid() === 0 ? ['--no-sandbox'] : []), `--user-data-dir=${join(dir, 'profil')}`],
  env: { ...process.env, SOFTHSM2_CONF: card.config, SARU_PKCS11_MODULE: SOFTHSM_MODULE },
  timeout: 90_000,
});

async function save(name, action) {
  const path = join(dir, name);
  await app.evaluate(({ session }, target) => {
    globalThis.saved = new Promise((done) => {
      session.defaultSession.once('will-download', (_event, item) => {
        item.setSavePath(target);
        item.once('done', (_done, state) => done(state));
      });
    });
  }, path);
  await action();
  assert.equal(await app.evaluate(() => globalThis.saved), 'completed');
  return readFileSync(path);
}

try {
  const page = await app.firstWindow({ timeout: 90_000 });
  await expect(page.locator('.site-header')).toContainText(`UDF Editör ${version}`, { timeout: 30_000 });
  await page.getByRole('button', { name: 'Yeni Belge' }).click();
  await page.locator('.uyap-editor-content').click();
  await page.keyboard.type('Linux denemesi ğüşıöç');

  const plain = await save('belge.udf', () => page.getByRole('button', { name: /UDF indir/ }).click());
  const zip = await JSZip.loadAsync(plain);
  assert.match(await zip.file('content.xml').async('string'), /Linux denemesi ğüşıöç/);

  const signed = await save('imzali.udf', async () => {
    const pinWindow = app.waitForEvent('window');
    await page.getByRole('button', { name: 'İmzala', exact: true }).click();
    const pin = await pinWindow;
    await expect(pin.locator('#subject')).toContainText('Deneme Imza');
    await pin.locator('#pin').fill(PIN);
    await pin.locator('#submit').click();
  });
  const result = await verifyUdfSignature(signed);
  assert.equal(result.valid, true);
  assert.equal(result.signers[0].commonName, 'Deneme Imza');

  // Kaydedilmemiş belgede kapanış sorulur: Vazgeç pencereyi, sunucuyu ve belgeyi korur.
  await page.locator('.uyap-editor-content').click();
  await page.keyboard.type(' ek');
  const close = (choice) =>
    app.evaluate(async ({ app: electronApp, dialog }, answer) => {
      let asked = 0;
      dialog.showMessageBoxSync = () => {
        asked += 1;
        return answer;
      };
      electronApp.quit();
      await new Promise((done) => setTimeout(done, 1500));
      return asked;
    }, choice);
  assert.equal(await close(0), 1, 'kapanış sorulmadı');
  assert.equal(await page.evaluate(async () => (await fetch('/kvkk')).status), 200);
  await expect(page.locator('.uyap-editor-content')).toContainText(' ek');
  if (process.env.SMOKE_SCREENSHOT) await page.screenshot({ path: process.env.SMOKE_SCREENSHOT });
  console.log(`[smoke-linux] ${version}: yazma, indirme ve imza tamam`);

  const exited = new Promise((done) => app.process().once('exit', () => done(true)));
  void close(1).catch(() => {});
  const timeout = new Promise((done) => setTimeout(done, 15_000, false).unref());
  assert.ok(await Promise.race([exited, timeout]), 'uygulama kapanmadı');
} finally {
  if (app.process().exitCode === null) app.process().kill('SIGKILL');
  card.remove();
  rmSync(dir, { recursive: true, force: true });
}
