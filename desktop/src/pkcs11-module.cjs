'use strict';

const fs = require('node:fs');

const WINDOWS_ENV_FALLBACKS = {
  systemroot: 'C:\\Windows',
  windir: 'C:\\Windows',
  programfiles: 'C:\\Program Files',
  'programfiles(x86)': 'C:\\Program Files (x86)',
};

function expandWindowsEnv(pattern, env) {
  return pattern.replace(/%([^%]+)%/g, (_match, rawName) => {
    const name = String(rawName).trim();
    const lower = name.toLowerCase();
    const source = env && typeof env === 'object' ? env : {};
    let value;
    if (Object.prototype.hasOwnProperty.call(source, name)) value = source[name];
    else {
      const key = Object.keys(source).find((item) => item.toLowerCase() === lower);
      if (key) value = source[key];
    }
    if (value === undefined || value === null || value === '') {
      value = WINDOWS_ENV_FALLBACKS[lower] ?? '';
    }
    return String(value).replace(/[\\/]+$/, '');
  });
}

function candidateModules({ platform = process.platform, env = process.env } = {}) {
  const override = env.SARU_PKCS11_MODULE?.trim();
  const windowsPatterns = [
    '%SystemRoot%\\System32\\akisp11.dll',
    '%ProgramFiles%\\AKIS\\akisp11.dll',
    '%ProgramFiles%\\TUBITAK\\AKIS\\akisp11.dll',
    '%ProgramFiles%\\AKIS\\x64\\akisp11.dll',
    '%ProgramFiles(x86)%\\AKIS\\akisp11.dll',
    '%SystemRoot%\\System32\\opensc-pkcs11.dll',
    '%ProgramFiles%\\OpenSC Project\\OpenSC\\pkcs11\\opensc-pkcs11.dll',
    '%SystemRoot%\\System32\\eTPKCS11.dll',
    '%SystemRoot%\\System32\\bit4ipki.dll',
    '%SystemRoot%\\System32\\siecap11.dll',
  ];
  const otherPaths = [
    '/usr/lib/x86_64-linux-gnu/opensc-pkcs11.so',
    '/usr/lib/opensc-pkcs11.so',
    '/Library/OpenSC/lib/opensc-pkcs11.so',
  ];
  const paths =
    platform === 'win32'
      ? windowsPatterns.map((pattern) => expandWindowsEnv(pattern, env))
      : otherPaths;
  return [override, ...paths].filter(Boolean);
}

/**
 * Makinede kurulu PKCS#11 modülünü bulur (AKİS `akisp11.dll` öncelikli, sonra
 * OpenSC/SafeNet/TürkTrust/E-Tuğra). Sürücü bundle edilmez; kurulu olan aranır.
 * Bulunamazsa `null`.
 */
function findPkcs11Module({
  platform = process.platform,
  env = process.env,
  existsSync = fs.existsSync,
} = {}) {
  for (const candidate of candidateModules({ platform, env })) {
    let exists = false;
    try {
      exists = Boolean(existsSync(candidate));
    } catch {
      exists = false;
    }
    if (exists) return candidate;
  }
  return null;
}

module.exports = { candidateModules, findPkcs11Module };
