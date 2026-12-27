import { execFileSync } from 'node:child_process';
import { appendFileSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** `0.1.5` → [0, 1, 5]; başka biçimde hata verir. */
function parse(version) {
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(version);
  if (!match) throw new Error(`Sürüm 1.2.3 biçiminde olmalı: ${version}`);
  return match.slice(1).map(Number);
}

function compare(a, b) {
  const [left, right] = [parse(a), parse(b)];
  const index = left.findIndex((value, i) => value !== right[i]);
  return index === -1 ? 0 : left[index] - right[index];
}

/**
 * Yayın kararı (docs/UDF_EDITOR.md §19.3): yalnız `main`'de ve sürüm, yayınlanmış en
 * yüksek sürümü geçtiyse yayınlanır.
 */
export function planRelease({ version, tags, ref }) {
  parse(version);
  const published = tags.filter((tag) => /^v\d+\.\d+\.\d+$/.test(tag)).map((tag) => tag.slice(1));
  const release =
    ref === 'refs/heads/main' && published.every((item) => compare(version, item) > 0);
  return { version, tag: `v${version}`, release };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { version } = JSON.parse(
    readFileSync(new URL('../package.json', import.meta.url), 'utf8'),
  );
  const tags = execFileSync('git', ['ls-remote', '--tags', '--refs', 'origin'], { encoding: 'utf8' })
    .split('\n')
    .filter(Boolean)
    .map((line) => line.split('refs/tags/')[1]);
  const plan = planRelease({ version, tags, ref: process.env.GITHUB_REF ?? '' });
  console.log(plan);
  if (process.env.GITHUB_OUTPUT) {
    appendFileSync(
      process.env.GITHUB_OUTPUT,
      Object.entries(plan).map(([key, value]) => `${key}=${value}\n`).join(''),
    );
  }
}
