const assert = require('assert');
const { describe, it } = require('node:test');
const { createSummaryHandler } = require('../utils/summary-handler.js');

// Synthetic k6 summary; no real run data.
const data = {
  metrics: {
    http_req_duration: { values: { avg: 50, 'p(95)': 80 } },
    http_reqs: { values: { count: 10, rate: 2 } }
  },
  root_group: { checks: [] }
};

describe('createSummaryHandler', () => {
  it('uses default file names when none are given', () => {
    const out = createSummaryHandler()(data);
    assert.deepStrictEqual(Object.keys(out).sort(), ['perf-summary.json', 'report.html']);
    assert.deepStrictEqual(JSON.parse(out['perf-summary.json']), data);
    assert.ok(out['report.html'].includes('BuggyBooks Performance Benchmark'));
  });

  it('writes the JSON, the named HTML and report.html with the same content', () => {
    const out = createSummaryHandler({
      jsonFilename: 'perf-summary-smoke.json',
      htmlFilename: 'report-smoke.html',
      title: 'Synthetic Smoke'
    })(data);
    assert.deepStrictEqual(Object.keys(out).sort(), [
      'perf-summary-smoke.json',
      'report-smoke.html',
      'report.html'
    ]);
    assert.strictEqual(out['report-smoke.html'], out['report.html']);
    assert.ok(out['report.html'].includes('Synthetic Smoke'));
  });

  it("strips a leading 'performance/' from the HTML file name", () => {
    const out = createSummaryHandler({ htmlFilename: 'performance/report-catalog.html' })(data);
    assert.ok('report-catalog.html' in out);
    assert.ok(!('performance/report-catalog.html' in out));
  });

  it('adds stdout from a string or a function', () => {
    assert.strictEqual(createSummaryHandler({ customStdout: 'done\n' })(data).stdout, 'done\n');
    const fromFn = createSummaryHandler({
      customStdout: (d) => `reqs=${d.metrics.http_reqs.values.count}`
    })(data);
    assert.strictEqual(fromFn.stdout, 'reqs=10');
  });

  it('omits stdout when no customStdout is set', () => {
    assert.ok(!('stdout' in createSummaryHandler()(data)));
  });

  it('passes the baseline through so a regression shows in the HTML', () => {
    const out = createSummaryHandler({
      baselineData: { metrics: { http_req_duration: { values: { avg: 50, 'p(95)': 50 } } } }
    })(data);
    assert.ok(out['report.html'].includes('REGRESSION'));
  });
});
