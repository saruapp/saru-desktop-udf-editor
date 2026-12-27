'use strict';

/**
 * Windows sertifika mağazası sağlayıcısı (CAPI listeleme + CNG/CAPI imza).
 *
 * Yerel köprüye eimza-bridge ile aynı sağlayıcı arayüzünü verir:
 * `listCertificates()`, `sign({ certificateId, hashAlgorithm, data })`.
 * `native` testlerde sahte modülle değiştirilebilir.
 */
function createWinCngProvider(native) {
  if (!native || typeof native.listCertificates !== 'function') {
    throw new Error('win-cng native modülü geçersiz.');
  }
  return {
    name: 'win-cng',
    async listCertificates() {
      const raw = await native.listCertificates();
      return (Array.isArray(raw) ? raw : []).map((item) => ({
        id: String(item.id),
        ...(item.subject ? { subject: String(item.subject) } : {}),
        ...(item.serialNumber ? { serialNumber: String(item.serialNumber) } : {}),
        certificate: item.certificate,
      }));
    },
    async sign({ certificateId, hashAlgorithm, data }) {
      if (typeof native.signCertificate !== 'function') {
        throw new Error('win-cng imza işlevi yok.');
      }
      return native.signCertificate(certificateId, hashAlgorithm, data);
    },
  };
}

function loadWinCngNative() {
  // eslint-disable-next-line global-require
  return require('../native/win-cng');
}

module.exports = { createWinCngProvider, loadWinCngNative };
