import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/** SoftHSM'in PKCS#11 modülü; kurulu değilse `undefined`. */
export const SOFTHSM_MODULE = [
  '/usr/lib/softhsm/libsofthsm2.so',
  '/usr/lib/x86_64-linux-gnu/softhsm/libsofthsm2.so',
].find((path) => existsSync(path));

/** İçinde deneme sertifikası ve anahtarı olan yazılımsal kart kurar. */
export function createSoftCard(pin) {
  const dir = mkdtempSync(join(tmpdir(), 'saru-hsm-'));
  const config = join(dir, 'softhsm2.conf');
  mkdirSync(join(dir, 'tokens'));
  writeFileSync(config, `directories.tokendir = ${join(dir, 'tokens')}\n`);
  const env = { ...process.env, SOFTHSM2_CONF: config };
  const run = (command, ...args) => execFileSync(command, args, { cwd: dir, stdio: 'pipe', env });
  run('softhsm2-util', '--init-token', '--free', '--label', 'kart', '--pin', pin, '--so-pin', pin);
  run(
    'openssl', 'req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2',
    '-subj', '/CN=Deneme Imza', '-keyout', 'key.pem', '-out', 'cert.pem',
  );
  run('openssl', 'pkcs8', '-topk8', '-nocrypt', '-in', 'key.pem', '-out', 'key.p8');
  run('openssl', 'x509', '-in', 'cert.pem', '-outform', 'DER', '-out', 'cert.der');
  run('softhsm2-util', '--import', 'key.p8', '--token', 'kart', '--label', 'imza', '--id', '01', '--pin', pin);
  run(
    'pkcs11-tool', '--module', SOFTHSM_MODULE, '--token-label', 'kart', '--login', '--pin', pin,
    '--write-object', 'cert.der', '--type', 'cert', '--id', '01', '--label', 'imza',
  );
  return {
    config,
    certificate: readFileSync(join(dir, 'cert.der')),
    remove: () => rmSync(dir, { recursive: true, force: true }),
  };
}
