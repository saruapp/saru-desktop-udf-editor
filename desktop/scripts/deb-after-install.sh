#!/bin/bash
# electron-builder'ın kurulum betiği yerine: chrome-sandbox her zaman setuid olur. Varsayılan
# betik root olarak denediği için Ubuntu 23.10+ kısıtını göremez ve uygulama açılmaz.

ln -sf '/opt/${sanitizedProductName}/${executable}' '/usr/bin/${executable}'
chmod 4755 '/opt/${sanitizedProductName}/chrome-sandbox' || true

if hash update-mime-database 2>/dev/null; then
    update-mime-database /usr/share/mime || true
fi

if hash update-desktop-database 2>/dev/null; then
    update-desktop-database /usr/share/applications || true
fi
