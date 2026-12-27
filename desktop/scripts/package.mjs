import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const scriptsDir = dirname(fileURLToPath(import.meta.url));
const isWin = process.platform === 'win32';
const target = (process.argv[2] || (process.platform === 'linux' ? 'linux' : 'nsis')).toLowerCase();
if (!['nsis', 'msix', 'linux'].includes(target)) {
  console.error('[package] Hedef nsis, msix veya linux olmalı.');
  process.exit(1);
}

function run(command, args, options = {}) {
  const result = spawnSync(command, args, {
    cwd: root,
    stdio: 'inherit',
    shell: options.shell ?? false,
    env: { ...process.env },
  });
  if (result.status !== 0) process.exit(result.status ?? 1);
}

if (process.platform === 'win32') {
  run(process.execPath, [join(scriptsDir, 'build-native.mjs')]);
  const nativeBinary = join(root, 'native', 'win-cng', 'build', 'Release', 'win_cng.node');
  if (!existsSync(nativeBinary)) {
    console.error('[package] win-cng native eklentisi derlenemedi.');
    process.exit(1);
  }
}

run(process.execPath, [join(scriptsDir, 'prepare-editor.mjs')]);

const args = {
  nsis: ['--win', 'nsis'],
  msix: ['--win', 'appx', '--config', 'electron-builder.store.yml'],
  linux: ['--linux', 'AppImage', 'deb', '--x64'],
}[target];
run('npx', ['--no-install', 'electron-builder', ...args, '--publish', 'never'], { shell: isWin });
