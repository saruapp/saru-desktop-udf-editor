'use strict';

const { readFileSync, writeFileSync } = require('node:fs');
const { createRequire } = require('node:module');
const path = require('node:path');

const ICON_PATH = path.join(__dirname, '..', 'src', 'icon.ico');

/** resedit ayrı bağımlılık değil; electron-builder'ın kendi kullandığı kopya. */
function loadResEdit() {
  const builder = createRequire(require.resolve('electron-builder/package.json'));
  const builderLib = createRequire(builder.resolve('app-builder-lib/package.json'));
  return builderLib('resedit');
}

/** Exe'nin içindeki varsayılan (Electron) simgeyi verilen .ico ile değiştirir. */
function setExeIcon(exePath, iconPath = ICON_PATH) {
  const { Data, NtExecutable, NtExecutableResource, Resource } = loadResEdit();
  const exe = NtExecutable.from(readFileSync(exePath));
  const resources = NtExecutableResource.from(exe);
  const icons = Data.IconFile.from(readFileSync(iconPath)).icons.map((item) => item.data);
  const [group] = Resource.IconGroupEntry.fromEntries(resources.entries);
  Resource.IconGroupEntry.replaceIconsForResource(
    resources.entries,
    group ? group.id : 1,
    group ? group.lang : 1033,
    icons,
  );
  resources.outputResource(exe);
  writeFileSync(exePath, Buffer.from(exe.generate()));
}

/**
 * electron-builder afterPack kancası. `signAndEditExecutable: false` iken electron-builder
 * exe'ye dokunmaz; simge burada, imzalama aracı indirilmeden konur.
 */
async function afterPack(context) {
  if (context.electronPlatformName !== 'win32') return;
  const exeName = `${context.packager.appInfo.productFilename}.exe`;
  setExeIcon(path.join(context.appOutDir, exeName));
  console.log(`[set-exe-icon] ${exeName} simgesi yerleştirildi.`);
}

module.exports = afterPack;
module.exports.ICON_PATH = ICON_PATH;
module.exports.loadResEdit = loadResEdit;
module.exports.setExeIcon = setExeIcon;
