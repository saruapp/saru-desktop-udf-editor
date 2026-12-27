'use strict';

const { randomUUID } = require('node:crypto');

/**
 * Editör sunucusunun PDF isteklerini uygulamanın kendi Chromium'uyla karşılar;
 * bilgisayarda Chrome ya da Edge gerekmez. İstek ve sonuç, sunucu sürecinin IPC
 * kanalından geçer (karşılığı lib/pdf.ts). Belge diske yazılmaz.
 */
const SCHEME = 'udf-pdf';

function createPdfPrinter({ BrowserWindow, session }) {
  const pages = new Map();
  const windows = new Map();
  let printSession = null;

  function getSession() {
    if (printSession) return printSession;
    printSession = session.fromPartition('udf-pdf');
    printSession.protocol.handle(SCHEME, (request) => {
      const html = pages.get(new URL(request.url).hostname);
      return html === undefined
        ? new Response(null, { status: 404 })
        : new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8' } });
    });
    return printSession;
  }

  async function print(id, html) {
    const pageId = randomUUID();
    const win = new BrowserWindow({
      show: false,
      webPreferences: { session: getSession(), sandbox: true, contextIsolation: true },
    });
    windows.set(id, win);
    pages.set(pageId, html);
    try {
      win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
      win.webContents.on('will-navigate', (event) => event.preventDefault());
      await win.loadURL(`${SCHEME}://${pageId}/`);
      // Sekme durakları yazı tipleri yüklendikten sonra ölçülür.
      await win.webContents
        .executeJavaScript(
          'document.fonts.ready.then(() => { window.expandUdfTabStops?.(document); })',
        )
        .catch(() => undefined);
      return await win.webContents.printToPDF({
        pageSize: 'A4',
        printBackground: true,
        preferCSSPageSize: true,
        margins: { top: 0, right: 0, bottom: 0, left: 0 },
        generateTaggedPDF: true,
      });
    } finally {
      pages.delete(pageId);
      windows.delete(id);
      if (!win.isDestroyed()) win.destroy();
    }
  }

  return {
    attach(child) {
      child.on('message', (message) => {
        if (message?.type === 'udf-pdf-cancel') {
          windows.get(message.id)?.destroy();
          return;
        }
        if (message?.type !== 'udf-pdf') return;
        const { id, html } = message;
        const reply = (result) => {
          if (child.connected) child.send({ type: 'udf-pdf-result', id, ...result });
        };
        print(id, html).then(
          (pdf) => reply({ pdf: pdf.toString('base64') }),
          (error) => reply({ error: error instanceof Error ? error.message : String(error) }),
        );
      });
    },
    closeAll() {
      for (const win of windows.values()) win.destroy();
    },
  };
}

module.exports = { createPdfPrinter };
