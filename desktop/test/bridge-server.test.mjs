import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { createBridgeServer } = require('../src/bridge-server.cjs');
const { createWinCngProvider } = require('../src/win-cng-provider.cjs');

const ALLOWED_ORIGIN = 'http://127.0.0.1:3100';

async function withServer(provider, options = {}) {
  const server = createBridgeServer({
    provider,
    version: '0.1.0-test',
    allowedOrigins: [ALLOWED_ORIGIN],
    host: '127.0.0.1',
    port: 0,
    ...options,
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  return {
    url: `http://127.0.0.1:${port}`,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

function fakeProvider(overrides = {}) {
  return {
    name: 'win-cng',
    async listCertificates() {
      return [
        {
          id: 'abc123',
          subject: 'Test Kullanıcı',
          serialNumber: '01ff',
          certificate: Buffer.from([1, 2, 3, 4]),
        },
      ];
    },
    async sign({ data }) {
      return Buffer.from([0x0a, data.length]);
    },
    ...overrides,
  };
}

test('bridge: health, certificates (base64 DER) ve CORS izinli origin', async () => {
  const ctx = await withServer(fakeProvider());
  try {
    const health = await fetch(`${ctx.url}/health`, {
      headers: { Origin: ALLOWED_ORIGIN },
    });
    assert.equal(health.status, 200);
    assert.equal(health.headers.get('access-control-allow-origin'), ALLOWED_ORIGIN);
    assert.deepEqual(await health.json(), {
      ok: true,
      name: 'saru-eimza-bridge',
      version: '0.1.0-test',
      provider: 'win-cng',
    });

    const certs = await fetch(`${ctx.url}/certificates`, {
      headers: { Origin: ALLOWED_ORIGIN },
    });
    assert.equal(certs.status, 200);
    const body = await certs.json();
    assert.equal(body.certificates.length, 1);
    assert.equal(body.certificates[0].id, 'abc123');
    assert.equal(body.certificates[0].subject, 'Test Kullanıcı');
    assert.equal(body.certificates[0].certificate, Buffer.from([1, 2, 3, 4]).toString('base64'));
  } finally {
    await ctx.close();
  }
});

test('bridge: origin izinli değilse 403 (CORS başlığı yok)', async () => {
  const ctx = await withServer(fakeProvider());
  try {
    const response = await fetch(`${ctx.url}/health`, {
      headers: { Origin: 'https://kotu.site' },
    });
    assert.equal(response.status, 403);
    assert.equal(response.headers.get('access-control-allow-origin'), null);
    assert.equal((await response.json()).error, 'origin-denied');
  } finally {
    await ctx.close();
  }
});

test('bridge: POST /sign base64 veriyi çözer, imzayı base64 döner', async () => {
  let received = null;
  const provider = fakeProvider({
    async sign(input) {
      received = input;
      return Buffer.from([9, 8, 7]);
    },
  });
  const ctx = await withServer(provider);
  try {
    const data = Buffer.from('signed-attrs');
    const response = await fetch(`${ctx.url}/sign`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ALLOWED_ORIGIN },
      body: JSON.stringify({
        certificateId: 'abc123',
        hashAlgorithm: 'SHA-384',
        data: data.toString('base64'),
      }),
    });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), {
      signature: Buffer.from([9, 8, 7]).toString('base64'),
    });
    assert.ok(received);
    assert.equal(received.certificateId, 'abc123');
    assert.equal(received.hashAlgorithm, 'SHA-384');
    assert.ok(Buffer.isBuffer(received.data));
    assert.deepEqual([...received.data], [...data]);
  } finally {
    await ctx.close();
  }
});

test('bridge: eksik alan/desteklenmeyen özet 400, sağlayıcı hatası 403', async () => {
  const provider = fakeProvider({
    async sign() {
      throw new Error('PIN iptal edildi');
    },
  });
  const ctx = await withServer(provider);
  try {
    const missing = await fetch(`${ctx.url}/sign`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ALLOWED_ORIGIN },
      body: JSON.stringify({ certificateId: 'abc123' }),
    });
    assert.equal(missing.status, 400);

    const badHash = await fetch(`${ctx.url}/sign`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ALLOWED_ORIGIN },
      body: JSON.stringify({
        certificateId: 'abc123',
        hashAlgorithm: 'MD5',
        data: 'AAAA',
      }),
    });
    assert.equal(badHash.status, 400);

    const signError = await fetch(`${ctx.url}/sign`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ALLOWED_ORIGIN },
      body: JSON.stringify({
        certificateId: 'abc123',
        hashAlgorithm: 'SHA-256',
        data: 'AAAA',
      }),
    });
    assert.equal(signError.status, 403);
    assert.equal((await signError.json()).error, 'PIN iptal edildi');
  } finally {
    await ctx.close();
  }
});

test('bridge: bilinmeyen yol 404, OPTIONS 204', async () => {
  const ctx = await withServer(fakeProvider());
  try {
    const notFound = await fetch(`${ctx.url}/yok`, {
      headers: { Origin: ALLOWED_ORIGIN },
    });
    assert.equal(notFound.status, 404);

    const preflight = await fetch(`${ctx.url}/sign`, {
      method: 'OPTIONS',
      headers: { Origin: ALLOWED_ORIGIN },
    });
    assert.equal(preflight.status, 204);
    assert.equal(preflight.headers.get('access-control-allow-origin'), ALLOWED_ORIGIN);
  } finally {
    await ctx.close();
  }
});

test('win-cng provider: native listeyi köprü şekline çevirir ve imzayı devreder', async () => {
  const calls = [];
  const provider = createWinCngProvider({
    listCertificates() {
      return [
        {
          id: 'abc',
          subject: 'Sertifika',
          serialNumber: '12',
          certificate: Buffer.from([1, 2]),
          keyType: 'rsa',
        },
      ];
    },
    signCertificate(...args) {
      calls.push(args);
      return Buffer.from([5, 6]);
    },
  });
  assert.equal(provider.name, 'win-cng');
  const certificates = await provider.listCertificates();
  assert.deepEqual(certificates, [
    {
      id: 'abc',
      subject: 'Sertifika',
      serialNumber: '12',
      certificate: Buffer.from([1, 2]),
    },
  ]);
  const data = Buffer.from('payload');
  const signature = await provider.sign({
    certificateId: 'abc',
    hashAlgorithm: 'SHA-256',
    data,
  });
  assert.deepEqual(signature, Buffer.from([5, 6]));
  assert.equal(calls.length, 1);
  assert.equal(calls[0][0], 'abc');
  assert.equal(calls[0][1], 'SHA-256');
  assert.deepEqual([...calls[0][2]], [...data]);
});
