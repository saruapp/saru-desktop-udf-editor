import { spawnSync } from 'node:child_process';
import {
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
} from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildLinuxSigner } from './build-linux-signer.mjs';
import { prepareDictionary, prepareEditorVendor } from './offline-assets.mjs';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
/** Editör sitesi deponun kökündedir. */
const editorDir = resolve(root, '..');
const dest = join(root, 'resources', 'udf-editor');
const isWin = process.platform === 'win32';
const desktopPkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));

function run(command, args, options = {}) {
  const result = spawnSync(command, args, {
    stdio: 'inherit',
    shell: isWin,
    ...options,
  });
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

if (process.env.SARU_SKIP_NEXT_BUILD !== '1') {
  console.log('[prepare-editor] Next.js production build…');
  const env = {
    ...process.env,
    NEXT_PUBLIC_IS_DESKTOP: '1',
    NEXT_PUBLIC_DESKTOP_VERSION: desktopPkg.version,
    NEXT_PUBLIC_DESKTOP_PLATFORM: process.platform,
  };
  delete env.UDF_EDITOR_STANDALONE;
  run('npm', ['run', 'build'], { cwd: editorDir, env });
}

const nextDir = join(editorDir, '.next');
if (!existsSync(join(nextDir, 'BUILD_ID'))) {
  console.error('[prepare-editor] .next build çıktısı bulunamadı.');
  process.exit(1);
}

rmSync(dest, { recursive: true, force: true });
mkdirSync(dest, { recursive: true });

console.log('[prepare-editor] .next + public + next.config aktarılıyor…');
cpSync(nextDir, join(dest, '.next'), {
  recursive: true,
  filter: (src) => {
    const rel = relative(nextDir, src);
    if (!rel) return true;
    const first = rel.split(sep)[0];
    // next start için gerekli değil; standalone çıktısı ve derleme önbelleği taşınmaz.
    return first !== 'standalone' && first !== 'cache';
  },
});
const publicDir = join(editorDir, 'public');
if (existsSync(publicDir)) {
  cpSync(publicDir, join(dest, 'public'), { recursive: true });
}
if (existsSync(join(editorDir, 'next.config.mjs'))) {
  cpSync(join(editorDir, 'next.config.mjs'), join(dest, 'next.config.mjs'));
}

console.log('[prepare-editor] çevrimdışı dosyalar (PDF, OCR, yazım sözlüğü) yerleştiriliyor…');
await prepareEditorVendor(join(dest, 'public', 'vendor'));
await prepareDictionary();

// Kilit dosyasıyla kurulur; pakete sitenin denenmiş sürümleri girer.
for (const name of ['package.json', 'package-lock.json']) {
  cpSync(join(editorDir, name), join(dest, name));
}
console.log('[prepare-editor] üretim bağımlılıkları kuruluyor (npm ci --omit=dev)…');
run('npm', ['ci', '--omit=dev', '--no-audit', '--no-fund'], { cwd: dest });
if (process.platform === 'linux') {
  console.log("[prepare-editor] Linux imza eklentisi (pkcs11js) derleniyor…");
  buildLinuxSigner(dest);
}
console.log(`[prepare-editor] hazır: ${dest}`);
