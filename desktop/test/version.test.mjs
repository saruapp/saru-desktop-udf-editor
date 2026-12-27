import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

/** Masaüstü sürüm numarasının editör derlemesine geçmesi (docs/UDF_EDITOR.md §18, AK1). */
const root = dirname(dirname(fileURLToPath(import.meta.url)));
const { version } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));

/**
 * `prepare-editor.mjs`'i sahte bir `npm` ile koşar ve derlemeye verilen ortamı döndürür.
 *
 * PATH'te sahte komuttan başka yalnız Windows'un kendi klasörü vardır (cmd.exe için); gerçek
 * derleme başlayamaz. Sahte komut hata koduyla
 * çıktığı için betik `resources` klasörüne dokunmadan durur.
 */
function buildEnvironment(extraEnv) {
  const dir = mkdtempSync(join(tmpdir(), 'saru-version-'));
  try {
    const out = join(dir, 'env.json');
    const dump = join(dir, 'dump.cjs');
    writeFileSync(
      dump,
      `require('node:fs').writeFileSync(${JSON.stringify(out)}, JSON.stringify(process.env));process.exit(3);`,
    );
    if (process.platform === 'win32') {
      writeFileSync(join(dir, 'npm.cmd'), `@"${process.execPath}" "${dump}"\r\n`);
    } else {
      writeFileSync(join(dir, 'npm'), `#!/bin/sh\nexec "${process.execPath}" "${dump}"\n`);
      chmodSync(join(dir, 'npm'), 0o755);
    }
    const systemDir = process.platform === 'win32' ? [join(process.env.SystemRoot, 'System32')] : [];
    const env = Object.fromEntries(
      Object.entries(process.env).filter(
        ([key]) => !/^(path|saru_skip_next_build|next_public_.*)$/i.test(key),
      ),
    );
    const result = spawnSync(process.execPath, [join(root, 'scripts', 'prepare-editor.mjs')], {
      env: { ...env, ...extraEnv, PATH: [dir, ...systemDir].join(delimiter) },
      encoding: 'utf8',
    });
    assert.ok(existsSync(out), `editör derlemesi çağrılmadı: ${result.stderr}`);
    assert.equal(result.status, 3, 'betik derleme hatasında durmalı');
    return JSON.parse(readFileSync(out, 'utf8'));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test("paket derlemesi package.json'daki sürümü alır", () => {
  const env = buildEnvironment({});
  assert.equal(env.NEXT_PUBLIC_IS_DESKTOP, '1');
  assert.equal(env.NEXT_PUBLIC_DESKTOP_VERSION, version);
});

test('ortamda kalmış eski bir sürüm package.json sürümünün önüne geçmez', () => {
  const env = buildEnvironment({ NEXT_PUBLIC_DESKTOP_VERSION: '9.9.9' });
  assert.equal(env.NEXT_PUBLIC_DESKTOP_VERSION, version);
});

test('geliştirme penceresi de uygulamanın kendi sürümünü verir', () => {
  const main = readFileSync(join(root, 'src', 'main.cjs'), 'utf8');
  const dev = main.slice(main.indexOf("'dev', '-p'"), main.indexOf('editorAppDir();'));
  assert.match(dev, /NEXT_PUBLIC_IS_DESKTOP: '1'/);
  assert.match(dev, /NEXT_PUBLIC_DESKTOP_VERSION: app\.getVersion\(\)/);
});
