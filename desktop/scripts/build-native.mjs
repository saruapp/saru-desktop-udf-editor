import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

if (process.platform !== 'win32') {
  console.log('[build-native] win-cng yalnız Windows\'ta derlenir; atlandı.');
  process.exit(0);
}

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const nativeDir = join(root, 'native', 'win-cng');
const require = createRequire(import.meta.url);
let nodeGyp;
try {
  nodeGyp = require.resolve('node-gyp/bin/node-gyp.js');
} catch {
  console.error('[build-native] node-gyp bulunamadı. `npm ci` çalıştırın.');
  process.exit(1);
}
const args = [nodeGyp, 'rebuild'];
if (process.env.WIN_CNG_MSVS_VERSION) {
  args.push(`--msvs_version=${process.env.WIN_CNG_MSVS_VERSION}`);
}
const result = spawnSync(process.execPath, args, {
  cwd: nativeDir,
  stdio: 'inherit',
  env: { ...process.env },
});
process.exit(result.status ?? 1);
