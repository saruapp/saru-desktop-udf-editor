import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import type { Browser } from 'puppeteer-core';
import { injectTabStopScript } from 'js-udf-tools/browser';

/**
 * HTML → PDF (Chromium).
 *
 * Masaüstü paketinde uygulamanın kendi Chromium'u kullanılır (`printWithDesktop`);
 * bilgisayarda Chrome ya da Edge aranmaz. Sunucuda Puppeteer, tek instance havuzu:
 *
 * Chromium ilk PDF isteğinde lazy başlatılır ve işler arasında **yeniden
 * kullanılır**; her iş kendi `page`'ini açar ve `finally`'de kapatır. Boşta
 * `UDF_CHROMIUM_IDLE_MS` (varsayılan 60000) sonra tarayıcı kapanır; sonraki
 * işte yeniden açılır.
 *
 * Geliştirirken `PUPPETEER_EXECUTABLE_PATH` veya yaygın Chrome yolları kullanılır;
 * sunucuda bu yol ortam değişkeniyle verilir. Chromium yoksa uç 501 döner.
 */
function chromiumPath(): string | null {
  const configured = process.env.PUPPETEER_EXECUTABLE_PATH;
  if (configured) return configured;
  const candidates = [
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/usr/bin/google-chrome',
    '/snap/bin/chromium',
  ];
  return candidates.find((path) => existsSync(path)) ?? null;
}

function chromiumIdleMs(): number {
  const raw = process.env.UDF_CHROMIUM_IDLE_MS;
  const parsed = raw ? Number.parseInt(raw, 10) : Number.NaN;
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 60_000;
}

export class PdfUnavailableError extends Error {}

interface ChromiumPool {
  browser: Browser | null;
  launching: Promise<Browser> | null;
  active: number;
  idleTimer: ReturnType<typeof setTimeout> | null;
  hooksInstalled: boolean;
}

type GlobalWithPool = typeof globalThis & { __udfChromiumPool?: ChromiumPool };

function pool(): ChromiumPool {
  const globalState = globalThis as GlobalWithPool;
  if (!globalState.__udfChromiumPool) {
    globalState.__udfChromiumPool = {
      browser: null,
      launching: null,
      active: 0,
      idleTimer: null,
      hooksInstalled: false,
    };
  }
  return globalState.__udfChromiumPool;
}

async function closeBrowser(state: ChromiumPool): Promise<void> {
  const browser = state.browser;
  state.browser = null;
  state.launching = null;
  if (!browser) return;
  await browser.close().catch(() => undefined);
}

function installShutdownHooks(state: ChromiumPool): void {
  if (state.hooksInstalled) return;
  state.hooksInstalled = true;
  const shutdown = () => {
    void closeBrowser(state);
  };
  process.once('SIGTERM', shutdown);
  process.once('SIGINT', shutdown);
  process.once('beforeExit', shutdown);
}

function clearIdleTimer(state: ChromiumPool): void {
  if (state.idleTimer) {
    clearTimeout(state.idleTimer);
    state.idleTimer = null;
  }
}

function scheduleIdleClose(state: ChromiumPool): void {
  if (state.active > 0) return;
  clearIdleTimer(state);
  const timer = setTimeout(() => {
    if (state.active === 0) void closeBrowser(state);
  }, chromiumIdleMs());
  timer.unref?.();
  state.idleTimer = timer;
}

async function acquireBrowser(state: ChromiumPool): Promise<Browser> {
  clearIdleTimer(state);
  if (state.browser && state.browser.connected) return state.browser;
  if (state.launching) return state.launching;

  const puppeteer = await import('puppeteer-core');
  const executablePath = chromiumPath();
  if (!executablePath) {
    throw new PdfUnavailableError(
      'PDF motoru (Chromium) bu sunucuda yapılandırılmamış.',
    );
  }
  installShutdownHooks(state);
  state.launching = puppeteer.default
    .launch({
      executablePath,
      headless: true,
      args: ['--no-sandbox', '--disable-dev-shm-usage'],
    })
    .then((browser) => {
      state.browser = browser;
      state.launching = null;
      browser.on('disconnected', () => {
        if (state.browser === browser) state.browser = null;
      });
      return browser;
    })
    .catch((error: unknown) => {
      state.launching = null;
      throw error;
    });
  return state.launching;
}

interface DesktopPdfResult {
  type?: string;
  id?: string;
  pdf?: string;
  error?: string;
}

/** Masaüstü ana sürecine (desktop/src/pdf-printer.cjs) yazdırtır. */
function printWithDesktop(html: string, signal?: AbortSignal): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const id = randomUUID();
    const finish = (action: () => void) => {
      process.off('message', onMessage);
      process.off('disconnect', onDisconnect);
      signal?.removeEventListener('abort', onAbort);
      action();
    };
    const onMessage = (message: DesktopPdfResult) => {
      if (message?.type !== 'udf-pdf-result' || message.id !== id) return;
      const { pdf, error } = message;
      finish(() =>
        pdf ? resolve(Buffer.from(pdf, 'base64')) : reject(new Error(error ?? 'PDF oluşturulamadı.')),
      );
    };
    const onDisconnect = () => finish(() => reject(new Error('Uygulama kapandı.')));
    const onAbort = () => {
      process.send?.({ type: 'udf-pdf-cancel', id });
      finish(() => reject(new Error('Dönüştürme iptal edildi.')));
    };
    process.on('message', onMessage);
    process.on('disconnect', onDisconnect);
    signal?.addEventListener('abort', onAbort, { once: true });
    process.send?.({ type: 'udf-pdf', id, html });
  });
}

export async function renderPdf(
  html: string,
  signal?: AbortSignal,
): Promise<Buffer> {
  if (signal?.aborted) throw new Error('Dönüştürme iptal edildi.');
  if (process.env.UDF_DESKTOP_PDF === '1' && process.connected) {
    return printWithDesktop(injectTabStopScript(html), signal);
  }
  const executablePath = chromiumPath();
  if (!executablePath) {
    throw new PdfUnavailableError(
      'PDF motoru (Chromium) bu sunucuda yapılandırılmamış.',
    );
  }

  const state = pool();
  state.active += 1;
  clearIdleTimer(state);
  try {
    if (signal?.aborted) throw new Error('Dönüştürme iptal edildi.');
    const browser = await acquireBrowser(state);
    if (signal?.aborted) throw new Error('Dönüştürme iptal edildi.');
    const page = await browser.newPage();
    const onAbort = () => {
      void page.close().catch(() => undefined);
    };
    signal?.addEventListener('abort', onAbort, { once: true });
    try {
      if (signal?.aborted) throw new Error('Dönüştürme iptal edildi.');
      // Sekme durakları PDF'ten önce uygulanır (yazı tipleri sonrası ölçüm).
      await page.setContent(injectTabStopScript(html), { waitUntil: 'load' });
      // UDF tab durakları: sekme genişliklerini hedef duraklara göre ölç.
      await page
        .evaluate(async () => {
          const anyWindow = window as unknown as {
            expandUdfTabStops?: (root?: Document) => void;
          };
          await (document as unknown as { fonts?: { ready?: Promise<unknown> } })
            .fonts?.ready;
          anyWindow.expandUdfTabStops?.(document);
        })
        .catch(() => undefined);
      const pdf = await page.pdf({
        format: 'A4',
        printBackground: true,
        preferCSSPageSize: true,
      });
      if (signal?.aborted) throw new Error('Dönüştürme iptal edildi.');
      return Buffer.from(pdf);
    } finally {
      signal?.removeEventListener('abort', onAbort);
      await page.close().catch(() => undefined);
    }
  } finally {
    state.active = Math.max(0, state.active - 1);
    scheduleIdleClose(state);
  }
}
