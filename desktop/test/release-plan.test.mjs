import assert from 'node:assert/strict';
import test from 'node:test';
import { planRelease } from '../scripts/release-plan.mjs';

/** Yayın kararı (docs/UDF_EDITOR.md §19.3, AK3). */
const main = 'refs/heads/main';
const decide = (version, tags, ref = main) => planRelease({ version, tags, ref }).release;

test('sürüm yükselince yayınlanır, ilk sürüm de yayınlanır', () => {
  assert.equal(decide('0.1.5', []), true);
  assert.equal(decide('0.1.10', ['v0.1.9', 'v0.1.2']), true);
});

test('sürüm aynı kaldıysa ya da geriye gittiyse yayınlanmaz', () => {
  assert.equal(decide('0.1.5', ['v0.1.5']), false);
  assert.equal(decide('0.1.9', ['v0.1.10']), false);
});

test('main dışındaki dal ve katkı isteği yayın yapmaz', () => {
  assert.equal(decide('0.1.6', ['v0.1.5'], 'refs/heads/deneme'), false);
  assert.equal(decide('0.1.6', ['v0.1.5'], 'refs/pull/3/merge'), false);
});

test('sürüm olmayan etiketler sayılmaz, bozuk sürüm hata verir', () => {
  assert.equal(decide('0.1.5', ['deneme', 'v9']), true);
  assert.throws(() => decide('0.1', []), /1\.2\.3/);
});
