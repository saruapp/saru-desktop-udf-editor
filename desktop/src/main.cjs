'use strict';

const {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  session,
  shell,
} = require('electron');
const { spawn } = require('node:child_process');
const { existsSync } = require('node:fs');
const { createRequire } = require('node:module');
const net = require('node:net');
const path = require('node:path');

const {
  DEFAULT_HOST,
  DEFAULT_PORT,
  createBridgeServer,
} = require('./bridge-server.cjs');
const { createDesktopProvider } = require('./bridge-provider.cjs');
const { createLinuxProvider } = require('./linux-provider.cjs');
const { installSpellcheckDictionary, useSpellcheckDictionary } = require('./spellcheck.cjs');
const { createPdfPrinter } = require('./pdf-printer.cjs');
const { findPkcs11Module } = require('./pkcs11-module.cjs');
const { loadWinCngNative } = require('./win-cng-provider.cjs');

let mainWindow = null;
let editorServer = null;
let bridgeServer = null;
let bridgeUrl = '';
let pendingPin = null;
let quitting = false;
const pdfPrinter = createPdfPrinter({ BrowserWindow, session });
const PROMPT_TIMEOUT_MS = 120_000;
const APP_ICON = path.join(__dirname, process.platform === 'win32' ? 'icon.ico' : 'icon.png');

function freePort() {
  return new Promise((resolvePort, reject) => {
    const server = net.createServer();
    server.unref();
    server.on('error', reject);
    server.listen(0, DEFAULT_HOST, () => {
      const address = server.address();
      const port = typeof address === 'object' && address ? address.port : 0;
      server.close(() => resolvePort(port));
    });
  });
}

function waitForPort(port, timeoutMs) {
  const started = Date.now();
  return new Promise((resolve, reject) => {
    const attempt = () => {
      if (quitting) {
        reject(new Error('Uygulama kapatılıyor'));
        return;
      }
      const socket = net.connect({ host: DEFAULT_HOST, port });
      socket.once('connect', () => {
        socket.destroy();
        resolve();
      });
      socket.once('error', () => {
        socket.destroy();
        if (Date.now() - started >= timeoutMs) {
          reject(new Error(`Editör sunucusu ${timeoutMs} ms içinde açılmadı (port ${port})`));
          return;
        }
        setTimeout(attempt, 300);
      });
    };
    attempt();
  });
}

function ensureWindowShown(win) {
  let shown = false;
  const show = () => {
    if (shown || win.isDestroyed()) return;
    shown = true;
    win.show();
    win.focus();
  };
  win.once('ready-to-show', show);
  win.webContents.once('did-finish-load', () => setTimeout(show, 150));
}

/** PKCS#11 fallback PIN penceresi (CAPI/CNG'de PIN'i Windows sorar). */
function promptPin({ origin, subject }) {
  return new Promise((resolve) => {
    const win = new BrowserWindow({
      width: 460,
      height: 300,
      title: 'UDF Editör — İmza Onayı',
      icon: APP_ICON,
      resizable: false,
      show: false,
      alwaysOnTop: true,
      autoHideMenuBar: true,
      ...(mainWindow ? { parent: mainWindow } : {}),
      webPreferences: {
        preload: path.join(__dirname, 'pin-preload.cjs'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: false,
      },
    });
    win.setMenuBarVisibility(false);
    let settled = false;
    let timer = null;
    const finish = (pin) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      pendingPin = null;
      if (!win.isDestroyed()) win.close();
      resolve(typeof pin === 'string' ? pin : null);
    };
    pendingPin = { win, finish };
    ensureWindowShown(win);
    timer = setTimeout(() => finish(null), PROMPT_TIMEOUT_MS);
    void win.loadFile(path.join(__dirname, 'renderer', 'pin.html'));
    win.webContents.once('did-finish-load', () => {
      if (!win.isDestroyed()) win.webContents.send('pin-data', { origin, subject });
    });
    win.webContents.once('render-process-gone', () => finish(null));
    win.webContents.once('did-fail-load', () => finish(null));
    win.on('closed', () => {
      if (!settled) {
        settled = true;
        if (timer) clearTimeout(timer);
        pendingPin = null;
        resolve(null);
      }
    });
  });
}

function editorAppDir() {
  return path.join(process.resourcesPath, 'udf-editor');
}

function devEditorDir() {
  return path.join(__dirname, '..', '..');
}

async function startEditor() {
  if (process.env.UDF_EDITOR_URL) {
    const url = process.env.UDF_EDITOR_URL;
    let port = 3100;
    try {
      port = Number(new URL(url).port) || port;
    } catch {
      /* varsayılan */
    }
    return { url, port };
  }

  const port = Number(process.env.UDF_EDITOR_PORT || (app.isPackaged ? await freePort() : 3100));
  if (!app.isPackaged) {
    const dir = devEditorDir();
    const nextBin = require.resolve('next/dist/bin/next', { paths: [dir] });
    const nodeBin = process.env.npm_node_execpath || 'node';
    editorServer = spawn(nodeBin, [nextBin, 'dev', '-p', String(port)], {
      cwd: dir,
      env: {
        ...process.env,
        NODE_ENV: 'development',
        NEXT_PUBLIC_IS_DESKTOP: '1',
        NEXT_PUBLIC_DESKTOP_VERSION: app.getVersion(),
        NEXT_PUBLIC_DESKTOP_PLATFORM: process.platform,
        NEXT_TELEMETRY_DISABLED: '1',
      },
      stdio: 'inherit',
      windowsHide: true,
    });
  } else {
    const dir = editorAppDir();
    const nextBin = path.join(dir, 'node_modules', 'next', 'dist', 'bin', 'next');
    if (!existsSync(nextBin)) {
      throw new Error(`Paketlenmiş editör sunucusu bulunamadı: ${nextBin}`);
    }
    editorServer = spawn(
      process.execPath,
      [nextBin, 'start', '-p', String(port), '-H', DEFAULT_HOST],
      {
        cwd: dir,
        env: {
          ...process.env,
          ELECTRON_RUN_AS_NODE: '1',
          NODE_ENV: 'production',
          NEXT_PUBLIC_IS_DESKTOP: '1',
          NEXT_TELEMETRY_DISABLED: '1',
          UDF_DESKTOP_PDF: '1',
        },
        stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
        windowsHide: true,
      },
    );
    pdfPrinter.attach(editorServer);
  }
  const child = editorServer;
  child.once('exit', (code) => {
    if (editorServer === child) editorServer = null;
    if (!quitting) console.error(`[udf-editor-desktop] editör sunucusu kapandı (kod ${code})`);
  });
  child.once('error', (error) => {
    if (!quitting) console.error(`[udf-editor-desktop] editör sunucusu hatası: ${error.message}`);
  });

  await waitForPort(port, app.isPackaged ? 60000 : 180000);
  return { url: `http://${DEFAULT_HOST}:${port}`, port };
}

function createProvider() {
  if (process.platform === 'linux') {
    // js-udf-tools ve pkcs11js editörün kendi node_modules klasöründedir.
    const editorRequire = createRequire(
      path.join(app.isPackaged ? editorAppDir() : devEditorDir(), 'package.json'),
    );
    return createLinuxProvider({
      loadSigner: async () => editorRequire('js-udf-tools/signature-node'),
      promptPin,
    });
  }
  return createDesktopProvider({
    native: loadWinCngNative(),
    pkcs11Module: findPkcs11Module(),
    promptPin,
  });
}

async function startBridge(version, editorPort) {
  const provider = createProvider();
  const port = Number(process.env.SARU_BRIDGE_PORT || DEFAULT_PORT);
  const extraOrigins = (process.env.SARU_BRIDGE_ALLOWED_ORIGINS || '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
  const allowedOrigins = [
    `http://${DEFAULT_HOST}:${editorPort}`,
    `http://localhost:${editorPort}`,
    ...extraOrigins,
  ];
  const server = createBridgeServer({
    provider,
    version,
    allowedOrigins,
    host: DEFAULT_HOST,
    port,
  });
  const listen = (targetPort) =>
    new Promise((resolve, reject) => {
      const onError = (error) => {
        server.off('listening', onListening);
        reject(error);
      };
      const onListening = () => {
        server.off('error', onError);
        resolve();
      };
      server.once('error', onError);
      server.once('listening', onListening);
      server.listen(targetPort, DEFAULT_HOST);
    });
  try {
    await listen(port);
  } catch (error) {
    if (error && error.code === 'EADDRINUSE') {
      // Başka bir yardımcı (ör. saru-eimza-bridge) portu tutuyorsa çakışma
      // yerine boş bir porta geç; editör çalışma anı URL'sini preload ile alır.
      await listen(0);
    } else {
      throw error;
    }
  }
  const address = server.address();
  bridgeUrl = `http://${DEFAULT_HOST}:${typeof address === 'object' && address ? address.port : port}`;
  bridgeServer = server;
}

function createWindow(url) {
  mainWindow = new BrowserWindow({
    width: 1320,
    height: 900,
    minWidth: 960,
    minHeight: 640,
    title: 'UDF Editör',
    icon: APP_ICON,
    show: false,
    autoHideMenuBar: true,
    backgroundColor: '#ffffff',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      ...(bridgeUrl ? { additionalArguments: [`--saru-bridge-url=${bridgeUrl}`] } : {}),
    },
  });
  mainWindow.setMenuBarVisibility(false);
  ensureWindowShown(mainWindow);
  mainWindow.on('closed', () => {
    mainWindow = null;
    pdfPrinter.closeAll();
  });
  // Sayfa kaydedilmemiş belge yüzünden kapanmayı durdurursa Electron hiçbir şey göstermez;
  // pencere kapanmıyormuş gibi olur. Soruyu burada sorarız.
  mainWindow.webContents.on('will-prevent-unload', (event) => {
    const choice = dialog.showMessageBoxSync(mainWindow, {
      type: 'warning',
      title: 'UDF Editör',
      message: 'İndirilmemiş değişiklikler var.',
      detail: 'Kapatırsanız bu değişiklikler kaybolur.',
      buttons: ['Vazgeç', 'Kapat'],
      defaultId: 0,
      cancelId: 0,
      noLink: true,
    });
    if (choice === 1) event.preventDefault();
    else quitting = false;
  });
  mainWindow.webContents.setWindowOpenHandler(({ url: target }) => {
    if (/^https?:\/\//i.test(target)) void shell.openExternal(target);
    return { action: 'deny' };
  });
  mainWindow.webContents.on('will-navigate', (event, target) => {
    if (target === url || target.startsWith(`${url}/`) || target.startsWith(`${url}?`)) return;
    event.preventDefault();
    if (/^https?:\/\//i.test(target)) void shell.openExternal(target);
  });
  void mainWindow.loadURL(url);
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
  });

  // Oturum açılmadan önce yerleşmeli; yoksa Chromium sözlüğü Google'dan indirir.
  const spellcheckReady = installSpellcheckDictionary({
    sourceDir: app.isPackaged
      ? path.join(process.resourcesPath, 'dictionaries')
      : path.join(__dirname, '..', 'resources', 'dictionaries'),
    userDataDir: app.getPath('userData'),
  });

  app.whenReady().then(async () => {
    // Store paketinde kimliği Windows verir; elle konan ad görev çubuğu simgesini ayırır.
    if (!process.windowsStore) app.setAppUserModelId('tech.saruapp.udf-editor');
    useSpellcheckDictionary(session.defaultSession, spellcheckReady);
    quitting = false;
    ipcMain.on('pin-submit', (event, pin) => {
      if (pendingPin && pendingPin.win.webContents === event.sender) {
        pendingPin.finish(typeof pin === 'string' ? pin : null);
      }
    });
    ipcMain.on('pin-cancel', (event) => {
      if (pendingPin && pendingPin.win.webContents === event.sender) {
        pendingPin.finish(null);
      }
    });
    try {
      const editor = await startEditor();
      try {
        await startBridge(app.getVersion(), editor.port);
      } catch (error) {
        dialog.showErrorBox(
          'E-imza köprüsü başlatılamadı',
          `${error instanceof Error ? error.message : String(error)}\n\n` +
            'UDF Editör açılacak; ancak masaüstü e-imza kullanılamayabilir.',
        );
      }
      createWindow(editor.url);
    } catch (error) {
      dialog.showErrorBox(
        'UDF Editör başlatılamadı',
        error instanceof Error ? error.message : String(error),
      );
      app.quit();
    }
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });

  app.on('before-quit', () => {
    quitting = true;
  });

  // Kapanış kesinleşince; kullanıcı vazgeçerse sunucu ve köprü çalışmaya devam eder.
  app.on('will-quit', () => {
    if (editorServer) {
      try {
        editorServer.kill();
      } catch {
        /* yoksay */
      }
      editorServer = null;
    }
    if (bridgeServer) {
      try {
        bridgeServer.close();
      } catch {
        /* yoksay */
      }
      bridgeServer = null;
    }
  });
}
