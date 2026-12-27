'use strict';

const { createServer } = require('node:http');

const BRIDGE_NAME = 'saru-eimza-bridge';
const HASH_ALGORITHMS = new Set(['SHA-256', 'SHA-384', 'SHA-512']);
const MAX_BODY_BYTES = 1024 * 1024;
const DEFAULT_HOST = '127.0.0.1';
const DEFAULT_PORT = 18725;

function base64(bytes) {
  return Buffer.from(bytes).toString('base64');
}

function errorStatus(message) {
  if (/çok büyük/i.test(message)) return 413;
  if (
    /bulunamadı|desteklenmeyen|zorunlu|geçersiz|boş|Buffer olmalı|PIN gerekli|ayarlanmamış/i.test(
      message,
    )
  ) {
    return 400;
  }
  return 403;
}

function readBody(request) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    request.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(Object.assign(new Error('İstek gövdesi çok büyük'), { status: 413 }));
        request.destroy();
        return;
      }
      chunks.push(chunk);
    });
    request.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    request.on('error', reject);
  });
}

/**
 * Masaüstü editörünün yerel imza köprüsü (eimza-bridge HTTP sözleşmesiyle aynı).
 *
 * - `GET /health` → `{ ok, name, version, provider, driver? }` (`driver`: kart sürücüsü kurulu mu, Linux)
 * - `GET /certificates` → `{ certificates: [{ id, subject?, serialNumber?, certificate }] }`
 * - `POST /sign` `{ certificateId, hashAlgorithm, data }` → `{ signature }`
 *
 * `Origin` başlığı olan tarayıcı istekleri yalnız `allowedOrigins` listesindeyse
 * kabul edilir (yerel sayfanın dışındaki siteler imza köprüsünü kullanamaz).
 */
function createBridgeServer({
  provider,
  version = '0.0.0',
  allowedOrigins = [],
  host = DEFAULT_HOST,
  port = DEFAULT_PORT,
}) {
  const origins = new Set(allowedOrigins);

  function corsHeaders(requestOrigin) {
    return {
      ...(requestOrigin ? { 'Access-Control-Allow-Origin': requestOrigin } : {}),
      ...(requestOrigin ? { Vary: 'Origin' } : {}),
      'Access-Control-Allow-Headers': 'Content-Type',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Cache-Control': 'no-store',
    };
  }

  function json(response, status, payload, requestOrigin) {
    const body = JSON.stringify(payload);
    response.writeHead(status, {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Length': Buffer.byteLength(body),
      ...corsHeaders(requestOrigin),
    });
    response.end(body);
  }

  return createServer(async (request, response) => {
    const requestOrigin = request.headers.origin;
    const originAllowed = !requestOrigin || origins.has(requestOrigin);
    try {
      const url = new URL(request.url ?? '/', `http://${host}:${port}`);
      if (request.method === 'OPTIONS') {
        if (!originAllowed) {
          json(response, 403, { error: 'origin-denied' }, undefined);
          return;
        }
        response.writeHead(204, corsHeaders(requestOrigin));
        response.end();
        return;
      }
      if (!originAllowed) {
        json(response, 403, { error: 'origin-denied', origin: requestOrigin }, undefined);
        return;
      }
      if (request.method === 'GET' && url.pathname === '/health') {
        json(
          response,
          200,
          {
            ok: true,
            name: BRIDGE_NAME,
            version,
            provider: provider.name,
            ...(provider.hasDriver ? { driver: provider.hasDriver() } : {}),
          },
          requestOrigin,
        );
        return;
      }
      if (request.method === 'GET' && url.pathname === '/certificates') {
        const certificates = await provider.listCertificates();
        json(
          response,
          200,
          {
            certificates: certificates.map((item) => ({
              id: item.id,
              ...(item.subject ? { subject: item.subject } : {}),
              ...(item.serialNumber ? { serialNumber: item.serialNumber } : {}),
              certificate: base64(item.certificate),
            })),
          },
          requestOrigin,
        );
        return;
      }
      if (request.method === 'POST' && url.pathname === '/sign') {
        let payload;
        try {
          payload = JSON.parse(await readBody(request));
        } catch (error) {
          const status = error?.status === 413 ? 413 : 400;
          json(response, status, { error: 'Geçersiz JSON' }, requestOrigin);
          return;
        }
        const certificateId =
          typeof payload?.certificateId === 'string' ? payload.certificateId : '';
        const hashAlgorithm =
          typeof payload?.hashAlgorithm === 'string' ? payload.hashAlgorithm : 'SHA-384';
        const data = typeof payload?.data === 'string' ? payload.data : '';
        if (!certificateId || !data) {
          json(response, 400, { error: 'certificateId ve data zorunlu' }, requestOrigin);
          return;
        }
        if (!HASH_ALGORITHMS.has(hashAlgorithm)) {
          json(
            response,
            400,
            { error: `Desteklenmeyen özet algoritması: ${hashAlgorithm}` },
            requestOrigin,
          );
          return;
        }
        try {
          const signature = await provider.sign({
            certificateId,
            hashAlgorithm,
            data: Buffer.from(data, 'base64'),
          });
          json(response, 200, { signature: base64(signature) }, requestOrigin);
        } catch (error) {
          const message = error instanceof Error ? error.message : 'İmzalama başarısız';
          json(response, errorStatus(message), { error: message }, requestOrigin);
        }
        return;
      }
      json(response, 404, { error: 'Bulunamadı' }, requestOrigin);
    } catch (error) {
      if (response.headersSent) return;
      json(
        response,
        500,
        { error: error instanceof Error ? error.message : 'Köprü hatası' },
        requestOrigin,
      );
    }
  });
}

module.exports = {
  BRIDGE_NAME,
  DEFAULT_HOST,
  DEFAULT_PORT,
  createBridgeServer,
};
