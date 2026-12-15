const assert = require('assert');
const { describe, it } = require('node:test');
const {
  generateHtmlReport,
  formatNumber,
  getMetricValue,
  calculateDelta,
  formatDelta,
  getDeltaStatus
} = require('../utils/html-reporter.js');

// Synthetic k6 summary shaped like handleSummary(data); no real run data.
function syntheticSummary(overrides = {}) {
  return {
    metrics: {
      http_req_duration: {
        values: { avg: 100, med: 90, 'p(90)': 150, 'p(95)': 200, 'p(99)': 300, max: 400 },
        thresholds: { 'p(95)<500': { ok: true } }
      },
      http_reqs: { values: { count: 1000, rate: 50 } },
      http_req_failed: { values: { rate: 0.01 } },
      iterations: { values: { count: 500 } },
      vus_max: { values: { max: 10 } },
      ...overrides
    },
    root_group: { checks: [] }
  };
}

describe('html-reporter helpers', () => {
  it('formatNumber rounds and returns N/A for missing values', () => {
    assert.strictEqual(formatNumber(1.23456), '1.23');
    assert.strictEqual(formatNumber(1.5, 0), '2');
    assert.strictEqual(formatNumber(undefined), 'N/A');
    assert.strictEqual(formatNumber(null), 'N/A');
    assert.strictEqual(formatNumber(NaN), 'N/A');
  });

  it('getMetricValue reads both values-wrapped and flat k6 metrics', () => {
    assert.strictEqual(getMetricValue({ values: { avg: 12 } }, 'avg'), 12);
    assert.strictEqual(getMetricValue({ avg: 7 }, 'avg'), 7);
    assert.strictEqual(getMetricValue({ values: {} }, 'avg'), undefined);
    assert.strictEqual(getMetricValue(undefined, 'avg'), undefined);
  });

  it('calculateDelta gives percent change and null when it cannot compare', () => {
    assert.strictEqual(calculateDelta(120, 100), 20);
    assert.strictEqual(calculateDelta(80, 100), -20);
    assert.strictEqual(calculateDelta(100, 0), null);
    assert.strictEqual(calculateDelta(undefined, 100), null);
    assert.strictEqual(calculateDelta(100, NaN), null);
  });

  it('formatDelta signs positive deltas only', () => {
    assert.strictEqual(formatDelta(12.345), '+12.35%');
    assert.strictEqual(formatDelta(-3), '-3.00%');
    assert.strictEqual(formatDelta(0), '0.00%');
    assert.strictEqual(formatDelta(null), 'N/A');
  });

  it('getDeltaStatus applies the 10% warning and 20% regression thresholds', () => {
    assert.strictEqual(getDeltaStatus(25).cls, 'badge-fail');
    assert.strictEqual(getDeltaStatus(25).isRegression, true);
    assert.strictEqual(getDeltaStatus(20).cls, 'badge-warn');
    assert.strictEqual(getDeltaStatus(20).isRegression, false);
    assert.strictEqual(getDeltaStatus(15).cls, 'badge-warn');
    assert.ok(getDeltaStatus(10).text.startsWith('PASS'));
    assert.ok(getDeltaStatus(0).text.startsWith('IMPROVED'));
    assert.ok(getDeltaStatus(-5).text.startsWith('IMPROVED'));
    assert.deepStrictEqual(getDeltaStatus(null), {
      text: 'N/A',
      cls: 'badge-info',
      isRegression: false
    });
  });
});

describe('generateHtmlReport', () => {
  it('renders a self-contained document with the PASSED badge for a healthy run', () => {
    const html = generateHtmlReport(syntheticSummary(), { title: 'Synthetic Smoke' });
    assert.ok(html.startsWith('<!DOCTYPE html>') || html.trimStart().startsWith('<!DOCTYPE html>'));
    assert.ok(html.includes('Synthetic Smoke'));
    assert.ok(html.includes('status-badge badge-pass">PASSED<'));
    assert.ok(!/<script[^>]+src=/i.test(html), 'report must not load external scripts');
  });

  it('escapes the title so it cannot inject markup', () => {
    const html = generateHtmlReport(syntheticSummary(), { title: '<img src=x onerror=alert(1)>' });
    assert.ok(!html.includes('<img src=x'));
    assert.ok(html.includes('&lt;img src=x onerror=alert(1)&gt;'));
  });

  it('shows FAILED when a threshold is breached', () => {
    const html = generateHtmlReport(
      syntheticSummary({
        http_req_duration: {
          values: { avg: 100, 'p(95)': 900 },
          thresholds: { 'p(95)<500': { ok: false } }
        }
      })
    );
    assert.ok(html.includes('status-badge badge-fail">FAILED<'));
  });

  it('treats a legacy boolean threshold of true as breached', () => {
    const html = generateHtmlReport(
      syntheticSummary({
        http_req_duration: { values: { avg: 100 }, thresholds: { 'p(95)<500': true } }
      })
    );
    assert.ok(html.includes('status-badge badge-fail">FAILED<'));
  });

  it('shows REGRESSION when p95 is more than 20% over the baseline', () => {
    const baselineData = {
      metrics: { http_req_duration: { values: { avg: 100, 'p(90)': 150, 'p(95)': 150 } } }
    };
    const html = generateHtmlReport(syntheticSummary(), { baselineData });
    assert.ok(html.includes('status-badge badge-fail">REGRESSION<'));
    assert.ok(html.includes('+33.33%'));
  });

  it('stays PASSED when the run is within 10% of the baseline', () => {
    const baselineData = {
      metrics: { http_req_duration: { values: { avg: 100, 'p(90)': 150, 'p(95)': 195 } } }
    };
    const html = generateHtmlReport(syntheticSummary(), { baselineData });
    assert.ok(html.includes('status-badge badge-pass">PASSED<'));
  });

  it('simulated regression inflates p95 by 25% against the baseline', () => {
    const baselineData = {
      metrics: { http_req_duration: { values: { avg: 100, 'p(90)': 150, 'p(95)': 200 } } }
    };
    const html = generateHtmlReport(syntheticSummary(), {
      baselineData,
      isRegressionSimulated: true
    });
    assert.ok(html.includes('status-badge badge-fail">REGRESSION<'));
    assert.ok(html.includes('+25.00%'));
  });

  it('handles an empty summary without throwing', () => {
    const html = generateHtmlReport({});
    assert.ok(html.includes('BuggyBooks k6 Performance Benchmark'));
  });
});
