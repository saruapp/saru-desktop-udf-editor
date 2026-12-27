'use strict';

const { createWinCngProvider } = require('./win-cng-provider.cjs');

function normalizeCertificates(list) {
  return (Array.isArray(list) ? list : [])
    .filter((item) => item && typeof item.id === 'string' && item.certificate)
    .map((item) => ({
      id: item.id,
      ...(item.subject ? { subject: String(item.subject) } : {}),
      ...(item.serialNumber ? { serialNumber: String(item.serialNumber) } : {}),
      certificate: item.certificate,
    }));
}

/**
 * Masaüstü köprü sağlayıcısı: önce Windows sertifika mağazası (CAPI/CNG,
 * UYAP yolu), mağazada uygun sertifika yoksa makinede kurulu PKCS#11 modülü
 * (`akisp11.dll` vb.) fallback. PKCS#11 imzasında PIN köprünün kendi
 * penceresinde sorulur; CAPI/CNG'de PIN'i Windows sağlayıcı penceresi sorar.
 */
function createDesktopProvider({
  native,
  pkcs11Module = null,
  promptPin = async () => null,
}) {
  const capi = createWinCngProvider(native);
  const subjects = new Map();

  function remember(certificates) {
    subjects.clear();
    for (const item of certificates) {
      if (item.subject) subjects.set(item.id, item.subject);
    }
  }

  return {
    name: 'win-cng',
    async listCertificates() {
      let storeCerts = [];
      try {
        storeCerts = await capi.listCertificates();
      } catch {
        storeCerts = [];
      }
      if (storeCerts.length > 0) {
        const normalized = normalizeCertificates(storeCerts);
        remember(normalized);
        return normalized;
      }
      if (!pkcs11Module || typeof native.listPkcs11Certificates !== 'function') {
        remember([]);
        return [];
      }
      const pkcs11Certs = normalizeCertificates(
        native.listPkcs11Certificates(pkcs11Module),
      );
      remember(pkcs11Certs);
      return pkcs11Certs;
    },
    async sign({ certificateId, hashAlgorithm, data }) {
      if (typeof certificateId === 'string' && certificateId.startsWith('pkcs11-')) {
        if (!pkcs11Module) throw new Error('PKCS#11 modülü bulunamadı');
        const subject = subjects.get(certificateId) || certificateId;
        const pin = await promptPin({ origin: 'UDF Editör', subject });
        if (pin === null || pin === undefined) throw new Error('PIN iptal edildi');
        return native.signPkcs11(pkcs11Module, certificateId, pin, hashAlgorithm, data);
      }
      return capi.sign({ certificateId, hashAlgorithm, data });
    },
  };
}

module.exports = { createDesktopProvider };
