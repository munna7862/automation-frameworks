const assert = require('assert');
const { describe, it, afterEach } = require('node:test');
const {
  getDeltaStatus,
  getMinAbsDeltaMs,
  generateMarkdown
} = require('../scripts/report-perf-summary.js');

// Synthetic summaries only.
function summary(p95) {
  return {
    metrics: {
      http_req_duration: { values: { avg: p95 / 2, 'p(90)': p95 * 0.9, 'p(95)': p95 } },
      http_req_failed: { values: { rate: 0 } }
    }
  };
}
const baseline = { metrics: { http_req_duration: { avg: 1.5, 'p(90)': 2.7, 'p(95)': 3 } } };

describe('drift gate noise floor', () => {
  afterEach(() => {
    delete process.env.PERF_MIN_ABS_DELTA_MS;
  });

  it('keeps percent-only behaviour when no floor is set', () => {
    assert.strictEqual(getMinAbsDeltaMs(), 0);
    assert.strictEqual(getDeltaStatus(25, 0.75).isRegression, true);
  });

  it('treats a large percent but tiny absolute delta as noise', () => {
    const status = getDeltaStatus(25, 0.75, 5);
    assert.strictEqual(status.isRegression, false);
    assert.ok(status.text.includes('NOISE'));
  });

  it('still fails when both percent and absolute deltas are over the gate', () => {
    assert.strictEqual(getDeltaStatus(25, 6, 5).isRegression, true);
  });

  it('reads the floor from PERF_MIN_ABS_DELTA_MS and ignores bad values', () => {
    process.env.PERF_MIN_ABS_DELTA_MS = '5';
    assert.strictEqual(getMinAbsDeltaMs(), 5);
    process.env.PERF_MIN_ABS_DELTA_MS = 'abc';
    assert.strictEqual(getMinAbsDeltaMs(), 0);
  });

  it('generateMarkdown flags a sub-floor jitter as noise and a real slowdown as regression', () => {
    process.env.PERF_MIN_ABS_DELTA_MS = '5';
    const jitter = generateMarkdown(summary(3.9), 'jitter', baseline);
    assert.strictEqual(jitter.hasRegression, false);
    assert.ok(jitter.md.includes('NOISE'));
    const slow = generateMarkdown(summary(12), 'slow', baseline);
    assert.strictEqual(slow.hasRegression, true);
  });
});
