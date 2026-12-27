'use strict';

const { createHash } = require('node:crypto');
const { findLinuxDrivers } = require('./linux-drivers.cjs');

const NO_DRIVER =
  'Kart sürücüsü bulunamadı. Kartınızın Linux sürücüsünü (örneğin AKİS) kurup yeniden deneyin.';
const NO_CARD =
  'Takılı kart bulunamadı. Kartı takıp yeniden deneyin. Kart takılıysa pcscd hizmetinin kurulu olduğuna bakın.';
const CARD_CHANGED =
  'Seçilen sertifika bulunamadı, kart değişmiş olabilir. Sertifikaları yenileyip yeniden seçin.';

function thumbprint(certificate) {
  const der = Buffer.isBuffer(certificate)
    ? certificate
    : typeof certificate === 'string'
      ? Buffer.from(certificate, 'base64')
      : Buffer.from(certificate);
  return createHash('sha1').update(der).digest('hex');
}

/** Sürücünün hata kodunu kullanıcının anlayacağı cümleye çevirir. */
function signError(error) {
  const text = String(error?.message ?? error);
  if (text.includes('CKR_PIN_LOCKED')) {
    return new Error('Kartın PIN kodu kilitli. Kilidi kart sağlayıcınızın aracıyla açın.');
  }
  if (/CKR_PIN_(INCORRECT|INVALID|LEN_RANGE)/.test(text)) return new Error('PIN yanlış.');
  if (/CKR_(TOKEN_NOT_PRESENT|DEVICE_REMOVED|SLOT_ID_INVALID)/.test(text)) {
    return new Error(NO_CARD);
  }
  return new Error(`İmza atılamadı: ${text}`);
}

/**
 * Linux imza sağlayıcısı: kart, kullanıcının kurduğu PKCS#11 sürücüsünden okunur.
 *
 * Sertifika kimliği sertifikanın parmak izidir. Listeleme ile imza arasında kart
 * değişirse parmak izi tutmaz ve imza atılmaz.
 */
function createLinuxProvider({
  loadSigner,
  findDrivers = findLinuxDrivers,
  promptPin = async () => null,
}) {
  async function readCards() {
    const cards = new Map();
    const drivers = findDrivers();
    if (drivers.length === 0) return cards;
    const { listPkcs11Certificates } = await loadSigner();
    for (const { path } of drivers) {
      let certificates = [];
      try {
        certificates = await listPkcs11Certificates({ modulePath: path });
      } catch {
        // Bu sürücü kartı görmüyor; sıradaki denenir.
      }
      for (const item of certificates) {
        const id = `pkcs11-${thumbprint(item.certificate)}`;
        if (!cards.has(id)) cards.set(id, { ...item, id, slotId: item.id, modulePath: path });
      }
    }
    return cards;
  }

  async function findCard(certificateId) {
    const cards = await readCards();
    const card = cards.get(certificateId);
    if (card) return card;
    if (cards.size > 0) throw new Error(CARD_CHANGED);
    throw new Error(findDrivers().length > 0 ? NO_CARD : NO_DRIVER);
  }

  return {
    name: 'pkcs11',
    /** Bilinen yerlerde kart sürücüsü var mı? Arayüz buna göre indirme sayfasını gösterir. */
    hasDriver: () => findDrivers().length > 0,
    async listCertificates() {
      return [...(await readCards()).values()].map(
        ({ id, subject, serialNumber, certificate }) => ({
          id,
          ...(subject ? { subject: String(subject) } : {}),
          ...(serialNumber ? { serialNumber: String(serialNumber) } : {}),
          certificate,
        }),
      );
    },
    async sign({ certificateId, hashAlgorithm, data }) {
      const selected = await findCard(certificateId);
      const pin = await promptPin({
        origin: 'UDF Editör',
        subject: selected.subject || certificateId,
      });
      if (pin === null || pin === undefined) throw new Error('PIN iptal edildi');
      // PIN beklenirken kart değişmiş olabilir.
      const current = await findCard(certificateId);
      const { createPkcs11Signer } = await loadSigner();
      let signer;
      try {
        signer = await createPkcs11Signer({
          modulePath: current.modulePath,
          certificateId: current.slotId,
          hashAlgorithm,
          pin,
        });
        return await signer.sign(data);
      } catch (error) {
        throw signError(error);
      } finally {
        signer?.close();
      }
    },
  };
}

module.exports = { createLinuxProvider };
