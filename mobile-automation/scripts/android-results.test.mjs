import { test } from 'node:test';
import assert from 'node:assert/strict';
import { assertBaselineResults } from './android-results.mjs';

const good = () =>
  ['01', '02', '03'].map((suffix) => ({ name: `AND_BASE_${suffix}: exercise`, status: 'passed' }));

test('accepts exactly the expected three passing results in any order', () => {
  assert.doesNotThrow(() => assertBaselineResults(good().reverse()));
});
test('rejects zero and missing tests', () => {
  assert.throws(() => assertBaselineResults([]));
  assert.throws(() => assertBaselineResults(good().slice(0, 2)));
});
test('rejects skipped, broken and failing results', () => {
  for (const status of ['skipped', 'broken', 'failed', 'unknown']) {
    const actual = good();
    actual[0].status = status;
    assert.throws(() => assertBaselineResults(actual));
  }
});
test('rejects duplicate and unexpected result names', () => {
  const duplicate = good();
  duplicate[0].name = duplicate[1].name;
  assert.throws(() => assertBaselineResults(duplicate));
  const unexpected = good();
  unexpected[0].name = 'AND_BASE_04: unexpected';
  assert.throws(() => assertBaselineResults(unexpected));
  assert.throws(() => assertBaselineResults([...good(), good()[0]]));
});
