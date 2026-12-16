const assert = require('assert');
const { describe, it } = require('node:test');
const { toSeconds, heapGrowthPercent } = require('../utils/soak-stats.js');

describe('soak-stats', () => {
  it('parses k6 durations', () => {
    assert.strictEqual(toSeconds('90s'), 90);
    assert.strictEqual(toSeconds('10m'), 600);
    assert.strictEqual(toSeconds('1h'), 3600);
    assert.strictEqual(toSeconds('500ms'), 0.5);
    assert.throws(() => toSeconds('10 minutes'), /Unsupported duration/);
  });

  // Synthetic samples: one per minute.
  const minute = 60000;
  const series = (values) => values.map((heapMb, i) => ({ t: i * minute, heapMb }));

  it('waits until the samples span two windows', () => {
    const samples = series([50, 51, 52]);
    assert.strictEqual(heapGrowthPercent(samples, 2 * minute, 2 * minute), null);
    assert.strictEqual(heapGrowthPercent([], minute, 0), null);
  });

  it('compares the first window with the last window', () => {
    // First 2 min average 50 MB, last 2 min (t=4..6) average 60 MB.
    const samples = series([50, 50, 55, 58, 60, 60, 60]);
    const growth = heapGrowthPercent(samples, 2 * minute, 6 * minute);
    assert.ok(Math.abs(growth - 20) < 1e-9, `expected 20%, got ${growth}`);
  });

  it('reports a shrinking heap as negative growth', () => {
    const samples = series([80, 80, 70, 60, 40, 40]);
    const growth = heapGrowthPercent(samples, minute, 5 * minute);
    assert.strictEqual(growth, -50);
  });
});
