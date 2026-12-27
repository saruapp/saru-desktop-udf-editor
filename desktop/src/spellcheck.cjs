'use strict';

const { copyFileSync, existsSync, mkdirSync, renameSync } = require('node:fs');
const path = require('node:path');

const LANGUAGE = 'tr';
/** Chromium'un `<userData>/Dictionaries` altında aradığı ad (sürümü adında). */
const DICTIONARY_FILE = 'tr-TR-4-0.bdic';

/**
 * Pakette gelen Türkçe yazım sözlüğünü Chromium'un baktığı klasöre koyar.
 *
 * Dosya yerindeyse Chromium sözlüğü Google'dan indirmez. Bu yüzden uygulama
 * hazır olmadan (oturum açılmadan) önce çağrılmalıdır. Sözlük pakette yoksa
 * veya kopyalanamazsa `false` döner; hata fırlatmaz.
 */
function installSpellcheckDictionary({ sourceDir, userDataDir }) {
  const targetDir = path.join(userDataDir, 'Dictionaries');
  const target = path.join(targetDir, DICTIONARY_FILE);
  try {
    if (existsSync(target)) return true;
    const source = path.join(sourceDir, DICTIONARY_FILE);
    if (!existsSync(source)) return false;
    mkdirSync(targetDir, { recursive: true });
    // Yarım kalmış kopya geçerli sözlük sanılmasın.
    const partial = `${target}.partial`;
    copyFileSync(source, partial);
    renameSync(partial, target);
    return true;
  } catch {
    return false;
  }
}

/**
 * Yazım denetimini yalnız Türkçeye bağlar. Sözlük yerleşmediyse denetimi
 * kapatır; internetten indirmeye düşmez.
 */
function useSpellcheckDictionary(session, installed) {
  if (installed) {
    session.setSpellCheckerLanguages([LANGUAGE]);
    return;
  }
  session.setSpellCheckerLanguages([]);
  session.setSpellCheckerEnabled(false);
}

module.exports = { DICTIONARY_FILE, installSpellcheckDictionary, useSpellcheckDictionary };
