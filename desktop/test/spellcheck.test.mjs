import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const require = createRequire(import.meta.url);
const {
  DICTIONARY_FILE,
  installSpellcheckDictionary,
  useSpellcheckDictionary,
} = require('../src/spellcheck.cjs');

function folders(t) {
  const base = mkdtempSync(join(tmpdir(), 'udf-spell-'));
  t.after(() => rmSync(base, { recursive: true, force: true }));
  const sourceDir = join(base, 'kaynak');
  mkdirSync(sourceDir);
  return { sourceDir, userDataDir: join(base, 'veri') };
}

function fakeSession() {
  const calls = [];
  return {
    calls,
    setSpellCheckerLanguages: (languages) => calls.push(['languages', languages]),
    setSpellCheckerEnabled: (enabled) => calls.push(['enabled', enabled]),
  };
}

test('spellcheck: sözlük userData/Dictionaries altına kopyalanır, yarım dosya kalmaz', (t) => {
  const { sourceDir, userDataDir } = folders(t);
  writeFileSync(join(sourceDir, DICTIONARY_FILE), 'sozluk');
  assert.equal(installSpellcheckDictionary({ sourceDir, userDataDir }), true);
  const target = join(userDataDir, 'Dictionaries', DICTIONARY_FILE);
  assert.equal(readFileSync(target, 'utf8'), 'sozluk');
  assert.equal(existsSync(`${target}.partial`), false);
});

test('spellcheck: yerindeki sözlüğe dokunulmaz', (t) => {
  const { sourceDir, userDataDir } = folders(t);
  writeFileSync(join(sourceDir, DICTIONARY_FILE), 'yeni');
  mkdirSync(join(userDataDir, 'Dictionaries'), { recursive: true });
  const target = join(userDataDir, 'Dictionaries', DICTIONARY_FILE);
  writeFileSync(target, 'eski');
  assert.equal(installSpellcheckDictionary({ sourceDir, userDataDir }), true);
  assert.equal(readFileSync(target, 'utf8'), 'eski');
});

test('spellcheck: pakette sözlük yoksa false döner', (t) => {
  assert.equal(installSpellcheckDictionary(folders(t)), false);
});

test('spellcheck: sözlük varsa yalnız Türkçe; yoksa denetim kapanır, indirme yapılmaz', () => {
  const ready = fakeSession();
  useSpellcheckDictionary(ready, true);
  assert.deepEqual(ready.calls, [['languages', ['tr']]]);

  const missing = fakeSession();
  useSpellcheckDictionary(missing, false);
  assert.deepEqual(missing.calls, [
    ['languages', []],
    ['enabled', false],
  ]);
});
