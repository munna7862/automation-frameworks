import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cellsFor, latestAttempts, parityIdsOf, renderMatrix, PARITY_IDS } from './parity-report';

test('reads the parity ID from a title or a tag label', () => {
  assert.deepEqual(parityIdsOf({ name: 'TC-SEL-012 PAR-09: Complete a purchase' }), ['PAR-09']);
  assert.deepEqual(
    parityIdsOf({ name: 'UI_WIZ_02: Validation', labels: [{ name: 'tag', value: '@PAR-08' }] }),
    ['PAR-08']
  );
  assert.deepEqual(parityIdsOf({ name: 'PAR-13 is not in the set' }), []);
});

test('a retried test counts by its last attempt', () => {
  const results = [
    { historyId: 'a', name: 'PAR-01', status: 'failed', stop: 1 },
    { historyId: 'a', name: 'PAR-01', status: 'passed', stop: 2 }
  ];
  assert.equal(latestAttempts(results).length, 1);
  assert.equal(cellsFor(results)['PAR-01'], 'pass');
});

test('one failing test marks the cell failed; skipped and missing tests show as none', () => {
  const cells = cellsFor([
    { historyId: 'a', name: 'PAR-02 one', status: 'passed' },
    { historyId: 'b', name: 'PAR-02 two', status: 'broken' },
    { historyId: 'c', name: 'PAR-03', status: 'skipped' }
  ]);
  assert.equal(cells['PAR-02'], 'fail');
  assert.equal(cells['PAR-03'], 'none');
  assert.equal(cells['PAR-12'], 'none');
});

test('renders a 12-row matrix with totals', () => {
  const all = Object.fromEntries(PARITY_IDS.map((id) => [id, 'pass'])) as never;
  const none = Object.fromEntries(PARITY_IDS.map((id) => [id, 'none'])) as never;
  const md = renderMatrix({ playwright: all, selenium: all, wdio: none });
  assert.equal(md.split('\n').filter((l) => l.startsWith('| PAR-')).length, 12);
  assert.match(md, /playwright: 12\/12, selenium: 12\/12, wdio: 0\/12/);
});
