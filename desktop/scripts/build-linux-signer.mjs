import { spawnSync } from 'node:child_process';
import { cpSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Linux'ta e-imza için pkcs11js'i derler ve verilen editör klasörünün
 * `node_modules`'una koyar; js-udf-tools onu oradan yükler (docs/UDF_EDITOR.md §19.4).
 *
 * Kullanım: node scripts/build-linux-signer.mjs [editör klasörü]
 */
const root = dirname(dirname(fileURLToPath(import.meta.url)));
const sourceDir = join(root, 'native', 'pkcs11');

const BROKEN = 'CK_RV rv = pkcs11->functionList->C_Initialize(pInitArgs);';
// Argümansız C_Initialize NULL göndermeli; AKİS boş yapı adresini CKR_ARGUMENTS_BAD ile reddediyor.
const PATCHED =
  'CK_RV rv = pkcs11->functionList->C_Initialize((argc > 0 && !is_empty(env, arg[0])) ? pInitArgs : nullptr);';

function npm(...args) {
  const result = spawnSync('npm', [...args, '--no-audit', '--no-fund'], {
    cwd: sourceDir,
    stdio: 'inherit',
  });
  if (result.status !== 0) throw new Error(`npm ${args[0]} başarısız`);
}

export function buildLinuxSigner(editorDir) {
  npm('ci', '--ignore-scripts');
  const packageDir = join(sourceDir, 'node_modules', 'pkcs11js');
  const cpp = join(packageDir, 'src', 'pkcs11.cpp');
  const source = readFileSync(cpp, 'utf8');
  if (!source.includes(BROKEN)) {
    throw new Error('pkcs11js içinde beklenen C_Initialize satırı yok; sürüm 2.1.7 mi?');
  }
  writeFileSync(cpp, source.replace(BROKEN, PATCHED));
  npm('rebuild', 'pkcs11js');

  const target = join(editorDir, 'node_modules', 'pkcs11js');
  rmSync(target, { recursive: true, force: true });
  cpSync(packageDir, target, {
    recursive: true,
    filter: (file) => !/[\\/]build[\\/]Release[\\/](obj\.target|\.deps)/.test(file),
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.platform !== 'linux') {
    console.log("[build-linux-signer] yalnız Linux'ta gerekir; atlandı.");
  } else {
    buildLinuxSigner(resolve(process.argv[2] ?? join(root, '..')));
  }
}
