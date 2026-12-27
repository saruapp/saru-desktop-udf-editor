'use strict';

const fs = require('node:fs');

/** Kart sürücülerinin (PKCS#11) Linux'taki bilinen yerleri. Sürücü pakete konmaz. */
const LINUX_DRIVERS = [
  {
    label: 'AKİS',
    paths: [
      '/usr/lib/libakisp11.so',
      '/usr/local/lib/libakisp11.so',
      '/usr/lib/x86_64-linux-gnu/libakisp11.so',
      '/usr/lib64/libakisp11.so',
    ],
  },
  { label: 'TürkTrust', paths: ['/usr/lib/libbit4ipki.so', '/usr/lib64/libbit4ipki.so'] },
  { label: 'E-Tuğra', paths: ['/usr/lib/libsiecap11.so', '/usr/lib64/libsiecap11.so'] },
  {
    label: 'SafeNet',
    paths: [
      '/usr/lib/libeTPkcs11.so',
      '/usr/lib64/libeTPkcs11.so',
      '/usr/lib/libeTPkcs11.so.1',
    ],
  },
  {
    label: 'OpenSC',
    paths: [
      '/usr/lib/x86_64-linux-gnu/opensc-pkcs11.so',
      '/usr/lib64/pkcs11/opensc-pkcs11.so',
      '/usr/lib/pkcs11/opensc-pkcs11.so',
      '/usr/lib/opensc-pkcs11.so',
    ],
  },
];

/** Kurulu sürücüler, arama sırasıyla. Aynı dosyaya giden bağlantılar bir kez sayılır. */
function findLinuxDrivers({
  env = process.env,
  existsSync = fs.existsSync,
  realpathSync = fs.realpathSync,
} = {}) {
  const override = env.SARU_PKCS11_MODULE?.trim();
  const candidates = [
    ...(override ? [{ label: 'Özel sürücü', path: override }] : []),
    ...LINUX_DRIVERS.flatMap(({ label, paths }) => paths.map((path) => ({ label, path }))),
  ];
  const seen = new Set();
  return candidates.filter(({ path }) => {
    if (!existsSync(path)) return false;
    let real = path;
    try {
      real = realpathSync(path);
    } catch {
      // Çözülemeyen bağlantı kendi yoluyla sayılır.
    }
    if (seen.has(real)) return false;
    seen.add(real);
    return true;
  });
}

module.exports = { LINUX_DRIVERS, findLinuxDrivers };
