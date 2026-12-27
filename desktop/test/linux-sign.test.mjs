import assert from 'node:assert/strict';
import { X509Certificate, verify } from 'node:crypto';
import { createRequire } from 'node:module';
import { after, before, describe, test } from 'node:test';
import { SOFTHSM_MODULE, createSoftCard } from './softhsm.mjs';

const require = createRequire(import.meta.url);
// pkcs11js'i `node scripts/build-linux-signer.mjs` buraya koyar.
const editorRequire = createRequire(new URL('../../package.json', import.meta.url));
const { findLinuxDrivers } = require('../src/linux-drivers.cjs');
const { createLinuxProvider } = require('../src/linux-provider.cjs');

const der = (text) => Buffer.from(text);
const driver = (path) => ({ label: path, path });

/** Kartları sürücü yoluna göre veren sahte imza modülü. */
function fakeSigner(cards, { signError, calls = [] } = {}) {
  return async () => ({
    listPkcs11Certificates: async ({ modulePath }) => {
      const list = typeof cards === 'function' ? cards(modulePath) : cards[modulePath];
      if (!list) throw new Error('CKR_GENERAL_ERROR');
      return list;
    },
    createPkcs11Signer: async (options) => {
      calls.push(options);
      return {
        sign: async () => {
          if (signError) throw new Error(signError);
          return Buffer.from('imza');
        },
        close: () => calls.push('close'),
      };
    },
  });
}

describe('sürücü arama', () => {
  const exists = (...paths) => ({
    env: {},
    existsSync: (path) => paths.includes(path),
    realpathSync: (path) => path,
  });

  test('AKİS, TürkTrust, E-Tuğra, SafeNet ve OpenSC bulunur, AKİS önce gelir', () => {
    const found = findLinuxDrivers(
      exists(
        '/usr/lib/x86_64-linux-gnu/opensc-pkcs11.so',
        '/usr/lib/libeTPkcs11.so',
        '/usr/lib/libsiecap11.so',
        '/usr/lib/libbit4ipki.so',
        '/usr/lib/libakisp11.so',
      ),
    );
    assert.deepEqual(
      found.map((item) => item.label),
      ['AKİS', 'TürkTrust', 'E-Tuğra', 'SafeNet', 'OpenSC'],
    );
  });

  test('aynı dosyaya giden iki yol bir kez sayılır', () => {
    const found = findLinuxDrivers({
      ...exists('/usr/lib/libakisp11.so', '/usr/lib64/libakisp11.so'),
      realpathSync: () => '/opt/akis/libakisp11.so',
    });
    assert.equal(found.length, 1);
  });

  test('sürücü yoksa liste boştur', () => {
    assert.deepEqual(findLinuxDrivers(exists()), []);
  });
});

describe('sertifika listesi ve imza', () => {
  const ayse = { id: 'pkcs11-1-0', subject: 'Ayşe', certificate: der('ayse') };
  const ali = { id: 'pkcs11-1-0', subject: 'Ali', certificate: der('ali') };

  test('ilk sürücü kartı görmezse kartı gören sürücü kullanılır', async () => {
    const calls = [];
    const provider = createLinuxProvider({
      findDrivers: () => [driver('opensc'), driver('akis')],
      loadSigner: fakeSigner({ akis: [ayse] }, { calls }),
      promptPin: async () => '1234',
    });
    const [certificate] = await provider.listCertificates();
    assert.equal(certificate.subject, 'Ayşe');
    await provider.sign({ certificateId: certificate.id, hashAlgorithm: 'SHA-384', data: der('x') });
    assert.equal(calls[0].modulePath, 'akis');
    assert.equal(calls.at(-1), 'close');
  });

  test('iki sürücünün gördüğü aynı sertifika bir kez listelenir', async () => {
    const provider = createLinuxProvider({
      findDrivers: () => [driver('akis'), driver('opensc')],
      loadSigner: fakeSigner({ akis: [ayse], opensc: [ayse] }),
    });
    assert.equal((await provider.listCertificates()).length, 1);
  });

  test('sürücü yoksa ve kart takılı değilse ayrı ayrı söylenir', async () => {
    const request = { certificateId: 'pkcs11-x', hashAlgorithm: 'SHA-384', data: der('x') };
    const noDriver = createLinuxProvider({ findDrivers: () => [] });
    assert.deepEqual(await noDriver.listCertificates(), []);
    assert.equal(noDriver.hasDriver(), false);
    await assert.rejects(noDriver.sign(request), /sürücüsü bulunamadı/);
    const noCard = createLinuxProvider({
      findDrivers: () => [driver('akis')],
      loadSigner: fakeSigner({ akis: [] }),
    });
    assert.deepEqual(await noCard.listCertificates(), []);
    assert.equal(noCard.hasDriver(), true);
    await assert.rejects(noCard.sign(request), /Takılı kart bulunamadı/);
  });

  test('PIN beklenirken kart değişirse imza atılmaz', async () => {
    let card = ayse;
    const calls = [];
    const provider = createLinuxProvider({
      findDrivers: () => [driver('akis')],
      loadSigner: fakeSigner(() => [card], { calls }),
      promptPin: async () => {
        card = ali;
        return '1234';
      },
    });
    const [{ id }] = await provider.listCertificates();
    await assert.rejects(
      provider.sign({ certificateId: id, hashAlgorithm: 'SHA-384', data: der('x') }),
      /kart değişmiş/,
    );
    assert.deepEqual(calls, []);
  });

  test('PIN vazgeçilirse karta gidilmez', async () => {
    const calls = [];
    const provider = createLinuxProvider({
      findDrivers: () => [driver('akis')],
      loadSigner: fakeSigner({ akis: [ayse] }, { calls }),
    });
    const [{ id }] = await provider.listCertificates();
    await assert.rejects(
      provider.sign({ certificateId: id, hashAlgorithm: 'SHA-384', data: der('x') }),
      /PIN iptal edildi/,
    );
    assert.deepEqual(calls, []);
  });

  for (const [code, message] of [
    ['CKR_PIN_INCORRECT', /PIN yanlış/],
    ['CKR_PIN_LOCKED', /kilitli/],
    ['CKR_DEVICE_REMOVED', /Takılı kart bulunamadı/],
  ]) {
    test(`${code} anlaşılır yazılır, oturum kapatılır`, async () => {
      const calls = [];
      const provider = createLinuxProvider({
        findDrivers: () => [driver('akis')],
        loadSigner: fakeSigner({ akis: [ayse] }, { calls, signError: code }),
        promptPin: async () => '1234',
      });
      const [{ id }] = await provider.listCertificates();
      await assert.rejects(
        provider.sign({ certificateId: id, hashAlgorithm: 'SHA-384', data: der('x') }),
        message,
      );
      assert.equal(calls.at(-1), 'close');
    });
  }
});

// CI'da yazılımsal kart zorunludur; geliştiricinin bilgisayarında yoksa atlanır.
const skip = !SOFTHSM_MODULE && !(process.env.CI && process.platform === 'linux');

describe('yazılımsal kartla gerçek imza', { skip }, () => {
  const PIN = '123456';
  let softCard;

  before(() => {
    assert.ok(SOFTHSM_MODULE, 'SoftHSM bulunamadı');
    softCard = createSoftCard(PIN);
    process.env.SOFTHSM2_CONF = softCard.config;
  });

  after(() => {
    delete process.env.SOFTHSM2_CONF;
    softCard?.remove();
  });

  const provider = (pin) =>
    createLinuxProvider({
      findDrivers: () => [driver(SOFTHSM_MODULE)],
      loadSigner: async () => editorRequire('js-udf-tools/signature-node'),
      promptPin: async () => pin,
    });

  test('sertifika listelenir, imza doğrulanır', async () => {
    const card = provider(PIN);
    const [certificate] = await card.listCertificates();
    assert.match(certificate.subject, /Deneme Imza/);
    const data = der('SARU');
    const signature = await card.sign({
      certificateId: certificate.id,
      hashAlgorithm: 'SHA-384',
      data,
    });
    const { publicKey } = new X509Certificate(softCard.certificate);
    assert.ok(verify('sha384', data, publicKey, Buffer.from(signature)));
  });

  test('yanlış PIN ile imza atılmaz', async () => {
    const card = provider('000000');
    const [{ id }] = await card.listCertificates();
    await assert.rejects(
      card.sign({ certificateId: id, hashAlgorithm: 'SHA-384', data: der('SARU') }),
      /PIN yanlış/,
    );
  });
});
