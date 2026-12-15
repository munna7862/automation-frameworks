import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import path from 'path';
import { computeKpis, mttr, readHistory, scanQuarantine } from './compute-kpis';
import type { NormalizedRun, NormalizedTest, TestStatus } from './normalize-results';

const t = (
  id: string,
  status: TestStatus,
  durationMs = 1000,
  extra: Partial<NormalizedTest> = {}
): NormalizedTest => ({
  id,
  title: `${id} synthetic test`,
  file: `tests/${id}.spec.ts`,
  status,
  retries: status === 'flaky' ? 1 : 0,
  durationMs,
  ...extra
});

const run = (
  runId: string,
  startedAt: string,
  tests: NormalizedTest[],
  extra: Partial<NormalizedRun> = {}
): NormalizedRun => ({
  schemaVersion: 1,
  runId,
  runAttempt: 1,
  workflow: 'Nightly Regression',
  framework: 'playwright',
  project: 'all',
  targetEnv: 'DOCKER',
  commit: 'abc1234',
  branch: 'main',
  event: 'schedule',
  startedAt,
  durationMs: 60000,
  tests,
  ...extra
});

const now = new Date('2026-12-16T00:00:00Z');
const runs: NormalizedRun[] = [
  run('1', '2026-12-10T03:00:00Z', [
    t('UI-01', 'passed', 2000),
    t('UI-02', 'flaky', 5000),
    t('UI-03', 'passed', 100)
  ]),
  run('2', '2026-12-11T03:00:00Z', [
    t('UI-01', 'failed', 2000, {
      errorSignature: 'expect(received).toBe(expected)',
      category: 'product-defect'
    }),
    t('UI-02', 'passed', 7000),
    t('UI-03', 'skipped', 0)
  ]),
  run('3', '2026-12-12T03:00:00Z', [
    t('UI-01', 'passed', 2000),
    t('UI-02', 'flaky', 6000),
    t('UI-03', 'passed', 100)
  ]),
  run('4', '2026-12-12T15:00:00Z', [
    t('UI-01', 'passed', 2000),
    t('UI-02', 'passed', 6000),
    t('UI-03', 'passed', 100)
  ]),
  // Outside the 30-day window: ignored.
  run('0', '2026-10-01T03:00:00Z', [t('UI-01', 'failed', 2000, { errorSignature: 'old' })]),
  // A k6 run: thresholds count towards pass rate but not towards slowest tests.
  run('5', '2026-12-12T04:00:00Z', [t('K6-http_req_duration', 'passed', 999999)], {
    framework: 'k6'
  })
];

test('computeKpis: window, pass-rate trend, flakiness, slowest and top errors', () => {
  const data = computeKpis(runs, { now, days: 30 });
  assert.equal(data.runCount, 5);
  assert.deepEqual(data.frameworks, ['k6', 'playwright']);
  const pw = data.passRateTrend.playwright ?? [];
  assert.deepEqual(
    pw.map((d) => d.date),
    ['2026-12-10', '2026-12-11', '2026-12-12']
  );
  assert.deepEqual(pw[1], {
    date: '2026-12-11',
    passed: 1,
    failed: 1,
    flaky: 0,
    total: 2,
    passRate: 0.5
  });
  assert.equal(pw[2].total, 6);
  assert.deepEqual(
    data.flakiness.map((f) => [f.id, f.runs, f.flakyRuns, f.index]),
    [['UI-02', 4, 2, 0.5]]
  );
  assert.deepEqual(
    data.quarantineCandidates.map((f) => f.id),
    ['UI-02']
  );
  assert.deepEqual(
    data.slowest.map((s) => [s.id, s.avgMs]),
    [
      ['UI-02', 6000],
      ['UI-01', 2000],
      ['UI-03', 100]
    ]
  );
  assert.deepEqual(data.topErrors, [
    { signature: 'expect(received).toBe(expected)', category: 'product-defect', count: 1, tests: 1 }
  ]);
});

test('computeKpis: a quarantined test is not suggested again', () => {
  const quarantine = [
    {
      file: 'x.spec.ts',
      line: 3,
      title: 'UI-02 synthetic test @quarantine',
      since: null,
      ageDays: null,
      overPolicy: false
    }
  ];
  assert.deepEqual(computeKpis(runs, { now, quarantine }).quarantineCandidates, []);
});

test('mttr: red nightly to next green, intentional bugs stay green, open incident reported', () => {
  const result = mttr(runs);
  assert.deepEqual(
    result.incidents.map((i) => [i.redAt, i.greenAt, i.hours]),
    [
      ['2026-10-01T03:00:00Z', '2026-12-10T03:00:00Z', 1680],
      ['2026-12-11T03:00:00Z', '2026-12-12T03:00:00Z', 24]
    ]
  );
  assert.equal(result.meanHours, 852);
  const recent = mttr(runs.slice(0, 4));
  assert.equal(recent.meanHours, 24);
  assert.equal(recent.open, false);
  const intentional = mttr([
    run('9', '2026-12-13T03:00:00Z', [t('UI-09', 'failed', 1, { category: 'intentional-bug' })])
  ]);
  assert.deepEqual(intentional.incidents, []);
  const stillRed = mttr([run('8', '2026-12-14T03:00:00Z', [t('UI-08', 'failed')])]);
  assert.equal(stillRed.open, true);
  assert.equal(stillRed.meanHours, null);
  // PR runs and other workflows never count.
  assert.deepEqual(
    mttr([run('7', '2026-12-14T03:00:00Z', [t('UI-08', 'failed')], { branch: 'feature' })])
      .incidents,
    []
  );
});

test('readHistory: walks month folders, skips latest/, duplicates and non-records', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'history-'));
  mkdirSync(path.join(dir, '2026', '12'), { recursive: true });
  mkdirSync(path.join(dir, 'latest'));
  writeFileSync(path.join(dir, '2026', '12', '2-1-Playwright.json'), JSON.stringify(runs[1]));
  writeFileSync(path.join(dir, '2026', '12', '1-1-Playwright.json'), JSON.stringify(runs[0]));
  writeFileSync(path.join(dir, '2026', '12', 'copy.json'), JSON.stringify(runs[0]));
  writeFileSync(path.join(dir, '2026', '12', 'broken.json'), '{ not json');
  writeFileSync(path.join(dir, '2026', '12', 'other.json'), JSON.stringify({ hello: 'world' }));
  writeFileSync(path.join(dir, 'latest', 'main-Playwright.json'), JSON.stringify(runs[3]));
  assert.deepEqual(
    readHistory(dir).map((r) => r.runId),
    ['1', '2']
  );
  assert.deepEqual(readHistory(path.join(dir, 'missing')), []);
});

test('scanQuarantine: finds @quarantine titles and flags ones past the 14-day policy', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'quarantine-'));
  writeFileSync(
    path.join(dir, 'Test_001.spec.ts'),
    [
      "test('UI-01 stable test', async () => {});",
      "test('UI-02 wobbly test @quarantine', async () => {});",
      "test.skip('UI-03 new quarantine @quarantine', async () => {});"
    ].join('\n')
  );
  writeFileSync(path.join(dir, 'helper.ts'), "// '@quarantine' in a non-spec file is ignored");
  const dates: Record<number, string> = { 2: '2026-11-20T00:00:00Z', 3: '2026-12-10T00:00:00Z' };
  const found = scanQuarantine(dir, now, (_f, line) => dates[line] ?? null);
  assert.deepEqual(
    found.map((q) => [q.line, q.title, q.ageDays, q.overPolicy]),
    [
      [2, 'UI-02 wobbly test @quarantine', 26, true],
      [3, 'UI-03 new quarantine @quarantine', 6, false]
    ]
  );
});
