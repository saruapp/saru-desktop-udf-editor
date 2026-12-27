import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Uygulamanın internete çıkmadan çalışması için gereken yardımcı dosyalar
 * (docs/UDF_EDITOR.md §13): PDF okuyucu, OCR motoru + Türkçe dil verisi ve
 * Türkçe yazım sözlüğü.
 */
const root = dirname(dirname(fileURLToPath(import.meta.url)));
const cacheDir = join(root, 'resources', 'offline-cache');
const dictionaryDir = join(root, 'resources', 'dictionaries');
const editorRequire = createRequire(join(root, '..', 'package.json'));

const OCR_LANGUAGE = {
  url: 'https://registry.npmjs.org/@tesseract.js-data/tur/-/tur-1.0.0.tgz',
  file: 'tur-1.0.0.tgz',
  sha256: '654a9480a3db18d18c31effd9cfd4d2a8c0acb26538fc5017cc6e53a5212e26e',
};
/** Sözlük biçimi Electron sürümüne bağlıdır; Electron yükseltilince birlikte güncellenir. */
const DICTIONARIES = {
  url: 'https://github.com/electron/electron/releases/download/v33.4.11/hunspell_dictionaries.zip',
  file: 'hunspell_dictionaries-33.4.11.zip',
  sha256: '2982cb8297498ba03f50a2d83868a76ad1281755b940ea91f0c80486c65217ec',
};
const { DICTIONARY_FILE } = createRequire(import.meta.url)('../src/spellcheck.cjs');

function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

/** Dosyayı önbellekten verir; yoksa indirir. Özet tutmazsa hata verir. */
async function download({ url, file, sha256: expected }) {
  const target = join(cacheDir, file);
  if (existsSync(target) && sha256(readFileSync(target)) === expected) return target;
  console.log(`[offline-assets] indiriliyor: ${url}`);
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url} indirilemedi (${response.status})`);
  const bytes = Buffer.from(await response.arrayBuffer());
  if (sha256(bytes) !== expected) throw new Error(`${file}: SHA-256 beklenenle aynı değil`);
  mkdirSync(cacheDir, { recursive: true });
  writeFileSync(target, bytes);
  return target;
}

/** PDF okuyucu, OCR motoru ve Türkçe dil verisini editörün `/vendor` klasörüne koyar. */
export async function prepareEditorVendor(vendorDir) {
  const pdfjsDir = dirname(editorRequire.resolve('pdfjs-dist/package.json'));
  const tesseractPackage = editorRequire.resolve('tesseract.js/package.json');
  const tesseractDir = dirname(tesseractPackage);
  const coreDir = dirname(createRequire(tesseractPackage).resolve('tesseract.js-core/package.json'));

  rmSync(vendorDir, { recursive: true, force: true });
  const pdfTarget = join(vendorDir, 'pdfjs');
  const ocrTarget = join(vendorDir, 'tesseract');
  mkdirSync(pdfTarget, { recursive: true });
  mkdirSync(ocrTarget, { recursive: true });

  copyFileSync(join(pdfjsDir, 'build', 'pdf.worker.min.js'), join(pdfTarget, 'pdf.worker.min.js'));
  copyFileSync(join(pdfjsDir, 'LICENSE'), join(pdfTarget, 'LICENSE'));
  copyFileSync(join(tesseractDir, 'dist', 'worker.min.js'), join(ocrTarget, 'worker.min.js'));
  copyFileSync(join(coreDir, 'LICENSE'), join(ocrTarget, 'LICENSE'));
  for (const name of ['tesseract-core-lstm.wasm.js', 'tesseract-core-simd-lstm.wasm.js']) {
    copyFileSync(join(coreDir, name), join(ocrTarget, name));
  }

  const archive = await download(OCR_LANGUAGE);
  const member = 'package/4.0.0_best_int/tur.traineddata.gz';
  // Göreli yol: Windows'ta GNU tar "C:" önekini uzak makine adı sanar.
  const result = spawnSync('tar', ['-xzf', OCR_LANGUAGE.file, member], {
    cwd: dirname(archive),
    stdio: 'inherit',
  });
  if (result.status !== 0) throw new Error('OCR dil verisi arşivden çıkarılamadı');
  copyFileSync(join(cacheDir, member), join(ocrTarget, 'tur.traineddata.gz'));
}

/** Türkçe yazım sözlüğünü lisansıyla birlikte `resources/dictionaries` altına koyar. */
export async function prepareDictionary() {
  const JSZip = editorRequire('jszip');
  const zip = await JSZip.loadAsync(readFileSync(await download(DICTIONARIES)));
  mkdirSync(dictionaryDir, { recursive: true });
  for (const name of [DICTIONARY_FILE, 'LICENSE']) {
    const entry = zip.file(name);
    if (!entry) throw new Error(`Sözlük arşivinde ${name} yok`);
    writeFileSync(join(dictionaryDir, name), await entry.async('nodebuffer'));
  }
}
