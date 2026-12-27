import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const require = createRequire(import.meta.url);
const read = (file) => readFileSync(join(root, file), 'utf8');

function icoSizes(buffer) {
  assert.equal(buffer.readUInt16LE(2), 1, 'ICO dosyası olmalı');
  return Array.from({ length: buffer.readUInt16LE(4) }, (_, i) => buffer[6 + i * 16] || 256);
}

test('simge dosyası Windows boyutlarının hepsini içerir', () => {
  const sizes = icoSizes(readFileSync(join(root, 'src', 'icon.ico')));
  for (const size of [16, 24, 32, 48, 256]) assert.ok(sizes.includes(size), `${size}px eksik`);
});

test('kurulum, Store paketi ve pencere SARU simgesini kullanır', () => {
  for (const file of ['electron-builder.yml', 'electron-builder.store.yml']) {
    assert.match(read(file), /^ {2}icon: src\/icon\.ico$/m, file);
    assert.match(read(file), /^ {2}buildResources: assets$/m, file);
  }
  assert.match(read('electron-builder.yml'), /^afterPack: scripts\/set-exe-icon\.cjs$/m);
  assert.equal(read('src/main.cjs').match(/^\s+icon: APP_ICON,$/gm)?.length, 2);
});

test('Store kutucukları doğru boyuttadır', () => {
  const tiles = {
    'StoreLogo.png': [50, 50],
    'Square44x44Logo.png': [44, 44],
    'Square150x150Logo.png': [150, 150],
    'Wide310x150Logo.png': [310, 150],
  };
  for (const [name, size] of Object.entries(tiles)) {
    const file = join(root, 'assets', 'appx', name);
    assert.ok(existsSync(file), `${name} yok`);
    const png = readFileSync(file);
    assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], size, name);
  }
});

test('paketlenen exe içindeki simge SARU simgesiyle değişir', () => {
  const { ICON_PATH, loadResEdit, setExeIcon } = require('../scripts/set-exe-icon.cjs');
  const { Data, NtExecutable, NtExecutableResource, Resource } = loadResEdit();
  const dir = mkdtempSync(join(tmpdir(), 'udf-icon-'));
  try {
    const exePath = join(dir, 'app.exe');
    writeFileSync(exePath, Buffer.from(NtExecutable.createEmpty(false, false).generate()));
    setExeIcon(exePath);
    setExeIcon(exePath); // ikinci paketlemede simge birikmemeli
    const { entries } = NtExecutableResource.from(NtExecutable.from(readFileSync(exePath)));
    const groups = Resource.IconGroupEntry.fromEntries(entries);
    assert.equal(groups.length, 1);
    const actual = groups[0].getIconItemsFromEntries(entries).map((i) => Buffer.from(i.bin ?? i.generate()));
    const expected = Data.IconFile.from(readFileSync(ICON_PATH)).icons.map((i) =>
      Buffer.from(i.data.bin ?? i.data.generate()),
    );
    assert.deepEqual(actual, expected);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
