'use strict';

const path = require('node:path');

let addon = null;

function loadAddon() {
  if (addon) return addon;
  if (process.platform !== 'win32') {
    throw new Error('Windows sertifika mağazası yalnızca Windows üzerinde kullanılabilir.');
  }
  const relative = path.join('build', 'Release', 'win_cng.node');
  const candidates = [path.join(__dirname, relative)];
  if (__dirname.includes('app.asar')) {
    candidates.push(
      path.join(__dirname.replace(/app\.asar(?=[\\/]|$)/, 'app.asar.unpacked'), relative),
    );
  }
  const errors = [];
  for (const candidate of candidates) {
    try {
      // eslint-disable-next-line import/no-dynamic-require
      addon = require(candidate);
      return addon;
    } catch (error) {
      errors.push(`${candidate}: ${error && error.message ? error.message : error}`);
    }
  }
  throw new Error(
    `win-cng eklentisi yüklenemedi (derlenmemiş olabilir). ${errors.join(' | ')}`,
  );
}

module.exports = {
  listCertificates() {
    return loadAddon().listCertificates();
  },
  signCertificate(certificateId, hashAlgorithm, data) {
    return loadAddon().signCertificate(certificateId, hashAlgorithm, data);
  },
  listPkcs11Certificates(modulePath) {
    return loadAddon().listPkcs11Certificates(modulePath);
  },
  signPkcs11(modulePath, certificateId, pin, hashAlgorithm, data) {
    return loadAddon().signPkcs11(modulePath, certificateId, pin, hashAlgorithm, data);
  },
};
