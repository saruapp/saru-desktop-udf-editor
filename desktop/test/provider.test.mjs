import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { createDesktopProvider } = require('../src/bridge-provider.cjs');
const { candidateModules, findPkcs11Module } = require('../src/pkcs11-module.cjs');

test('pkcs11-module: öncelik sırası (override, System32 akisp11, OpenSC)', () => {
  const env = {
    SystemRoot: 'D:\\Win',
    ProgramFiles: 'D:\\PF',
    'ProgramFiles(x86)': 'D:\\PF86',
  };
  const candidates = candidateModules({ platform: 'win32', env });
  assert.equal(candidates[0], 'D:\\Win\\System32\\akisp11.dll');
  assert.ok(candidates.includes('D:\\PF\\AKIS\\akisp11.dll'));
  assert.ok(candidates.includes('D:\\Win\\System32\\opensc-pkcs11.dll'));

  const override = candidateModules({
    platform: 'win32',
    env: { ...env, SARU_PKCS11_MODULE: ' E:\\custom\\akisp11.dll ' },
  });
  assert.equal(override[0], 'E:\\custom\\akisp11.dll');
});

test('pkcs11-module: ilk var olan yol bulunur, yoksa null', () => {
  const found = findPkcs11Module({
    platform: 'win32',
    env: { SystemRoot: 'D:\\Win', ProgramFiles: 'D:\\PF', 'ProgramFiles(x86)': 'D:\\PF86' },
    existsSync: (path) => path.endsWith('opensc-pkcs11.dll'),
  });
  assert.match(found, /opensc-pkcs11\.dll$/);
  assert.equal(
    findPkcs11Module({ platform: 'win32', env: {}, existsSync: () => false }),
    null,
  );
  assert.equal(
    findPkcs11Module({
      platform: 'win32',
      env: {},
      existsSync: () => {
        throw new Error('EACCES');
      },
    }),
    null,
  );
});

test('desktop provider: mağaza boşsa PKCS#11 fallback listeler; imzada PIN sorar', async () => {
  const calls = [];
  const native = {
    listCertificates() {
      return [];
    },
    signCertificate() {
      throw new Error('çağrılmamalı');
    },
    listPkcs11Certificates(modulePath) {
      calls.push(['list', modulePath]);
      return [
        {
          id: 'pkcs11-abc',
          subject: 'TEST İMZALAYAN',
          serialNumber: '01',
          certificate: Buffer.from([1, 2, 3]),
          keyType: 'rsa',
        },
      ];
    },
    signPkcs11(modulePath, id, pin, hash, data) {
      calls.push(['sign', modulePath, id, pin, hash, data.length]);
      return Buffer.from([9, 8, 7]);
    },
  };
  let prompted = null;
  const provider = createDesktopProvider({
    native,
    pkcs11Module: 'C:\\Windows\\System32\\akisp11.dll',
    promptPin: async (info) => {
      prompted = info;
      return '123456';
    },
  });
  assert.equal(provider.name, 'win-cng');
  const certs = await provider.listCertificates();
  assert.deepEqual(certs, [
    {
      id: 'pkcs11-abc',
      subject: 'TEST İMZALAYAN',
      serialNumber: '01',
      certificate: Buffer.from([1, 2, 3]),
    },
  ]);
  const signature = await provider.sign({
    certificateId: 'pkcs11-abc',
    hashAlgorithm: 'SHA-384',
    data: Buffer.from('signed-attrs'),
  });
  assert.deepEqual(signature, Buffer.from([9, 8, 7]));
  assert.deepEqual(prompted, { origin: 'UDF Editör', subject: 'TEST İMZALAYAN' });
  assert.deepEqual(calls[0], ['list', 'C:\\Windows\\System32\\akisp11.dll']);
  assert.deepEqual(calls[1], [
    'sign',
    'C:\\Windows\\System32\\akisp11.dll',
    'pkcs11-abc',
    '123456',
    'SHA-384',
    12,
  ]);
});

test('desktop provider: PIN iptali imzayı reddeder; mağaza doluysa CAPI kullanılır', async () => {
  const native = {
    listCertificates() {
      return [
        {
          id: 'capi-1',
          subject: 'Mağaza Sertifikası',
          certificate: Buffer.from([4, 5]),
        },
      ];
    },
    signCertificate(id, hash, data) {
      return Buffer.from([1, 1, id.length]);
    },
    listPkcs11Certificates() {
      throw new Error('çağrılmamalı');
    },
    signPkcs11() {
      throw new Error('çağrılmamalı');
    },
  };
  const provider = createDesktopProvider({
    native,
    pkcs11Module: 'C:\\Windows\\System32\\akisp11.dll',
    promptPin: async () => '999999',
  });
  const certs = await provider.listCertificates();
  assert.equal(certs.length, 1);
  assert.equal(certs[0].id, 'capi-1');
  const sig = await provider.sign({
    certificateId: 'capi-1',
    hashAlgorithm: 'SHA-256',
    data: Buffer.from('x'),
  });
  assert.deepEqual(sig, Buffer.from([1, 1, 6]));

  const cancelNative = {
    listCertificates: () => [],
    listPkcs11Certificates: () => [
      {
        id: 'pkcs11-z',
        subject: 'Kart',
        certificate: Buffer.from([1]),
      },
    ],
    signPkcs11() {
      throw new Error('çağrılmamalı');
    },
    signCertificate() {
      throw new Error('çağrılmamalı');
    },
  };
  const cancelled = createDesktopProvider({
    native: cancelNative,
    pkcs11Module: 'C:\\Windows\\System32\\akisp11.dll',
    promptPin: async () => null,
  });
  await cancelled.listCertificates();
  await assert.rejects(
    cancelled.sign({ certificateId: 'pkcs11-z', hashAlgorithm: 'SHA-384', data: Buffer.from('x') }),
    /PIN iptal edildi/,
  );
});
