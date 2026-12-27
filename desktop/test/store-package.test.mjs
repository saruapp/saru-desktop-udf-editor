import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
// Windows'ta git satır sonlarını CRLF yapabilir.
const read = (...parts) => readFileSync(join(root, ...parts), 'utf8').replace(/\r\n/g, '\n');

/** Store, kimlik Partner Center'dakiyle birebir aynı değilse paketi reddeder. */
test('Store kimliği Partner Center değerleriyle aynıdır', () => {
  const config = read('electron-builder.store.yml');
  for (const line of [
    'identityName: Saruapp.SaruUDFEditr',
    'publisher: CN=0662125C-C775-4980-96C9-2AC499B68664',
    'publisherDisplayName: Saruapp',
    'displayName: Saru UDF Editör',
  ]) {
    assert.ok(config.includes(`\n  ${line}\n`), line);
  }
});

test("Store'un kabul etmediği 0 ile başlayan sürüm kullanılmaz", () => {
  assert.match(JSON.parse(read('package.json')).version, /^[1-9]/);
});

test('Store paketinde uygulama kendi AppUserModelId değerini koymaz', () => {
  assert.match(read('src', 'main.cjs'), /if \(!process\.windowsStore\) app\.setAppUserModelId\(/);
});
