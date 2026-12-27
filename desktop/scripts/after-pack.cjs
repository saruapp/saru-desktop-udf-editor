'use strict';

const { chmodSync, renameSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');
const setExeIcon = require('./set-exe-icon.cjs');

/**
 * Chromium'un korumalı alanı (sandbox) ya kullanıcı ad alanı ya da root'a ait setuid
 * `chrome-sandbox` ister. .deb ikincisini kurar. AppImage kuramaz; Ubuntu 23.10+ kullanıcı
 * ad alanını da kısıtladığı için uygulama orada hiç açılmaz. Başlatıcı yalnız ikisi de
 * yoksa korumalı alanı kapatır.
 */
const LAUNCHER = `#!/bin/sh
here="$(dirname "$(readlink -f "$0")")"
if [ -u "$here/chrome-sandbox" ] || unshare --user true 2>/dev/null; then
  exec "$here/udf-editor.bin" "$@"
fi
exec "$here/udf-editor.bin" --no-sandbox "$@"
`;

module.exports = async function afterPack(context) {
  await setExeIcon(context);
  if (context.electronPlatformName !== 'linux') return;
  const executable = join(context.appOutDir, 'udf-editor');
  renameSync(executable, `${executable}.bin`);
  writeFileSync(executable, LAUNCHER);
  chmodSync(executable, 0o755);
};
