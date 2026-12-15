import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import path from 'path';
import {
  main,
  planRetention,
  readAggregates,
  readHistoryFiles,
  type HistoryFile
} from './retention';
import type { NormalizedRun, NormalizedTest, TestStatus } from './normalize-results';

const NOW = new Date('2026-12-16T00:00:00Z');

const t = (
  id: string,
  status: TestStatus,
  extra: Partial<NormalizedTest> = {}
): NormalizedTest => ({
  id,
  title: `${id} synthetic test`,
  file: `tests/${id}.spec.ts`,
  status,
  retries: status === 'flaky' ? 1 : 0,
  durationMs: 1000,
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

const file = (r: NormalizedRun): HistoryFile => ({
  relPath: `${r.startedAt.slice(0, 4)}/${r.startedAt.slice(5, 7)}/${r.runId}-${r.runAttempt}-${r.framework}.json`,
  run: r
});

const boom = {
  errorSignature: 'TimeoutError: locator.click #a1b2',
  category: 'test-defect' as const
};

test('rolls runs older than the window into monthly aggregates and keeps recent ones', () => {
  const old1 = run('1', '2026-08-03T01:30:00Z', [t('UI_A', 'passed'), t('UI_B', 'failed', boom)]);
  const old2 = run('2', '2026-08-04T01:30:00Z', [t('UI_A', 'flaky', boom), t('UI_B', 'passed')]);
  const old3 = run('3', '2026-07-30T01:30:00Z', [t('UI_A', 'passed')]);
  const recent = run('4', '2026-12-01T01:30:00Z', [t('UI_A', 'passed')]);

  const plan = planRetention([old1, old2, old3, recent].map(file), [], NOW, 90);

  assert.equal(plan.kept, 1);
  assert.deepEqual(plan.remove, [
    '2026/07/3-1-playwright.json',
    '2026/08/1-1-playwright.json',
    '2026/08/2-1-playwright.json'
  ]);
  assert.deepEqual(
    plan.aggregates.map((a) => a.month),
    ['2026-07', '2026-08']
  );

  const aug = plan.aggregates[1];
  assert.equal(aug.runs.length, 2);
  assert.deepEqual(
    aug.runs.map((r) => [r.runId, r.passed, r.failed, r.flaky, r.skipped]),
    [
      ['1', 1, 1, 0, 0],
      ['2', 1, 0, 1, 0]
    ]
  );
  const a = aug.tests.find((x) => x.id === 'UI_A');
  assert.deepEqual([a?.runs, a?.passed, a?.flaky, a?.totalDurationMs], [2, 1, 1, 2000]);
  assert.deepEqual(aug.errors, [
    { signature: boom.errorSignature, category: 'test-defect', count: 2 }
  ]);
});

test('the boundary: a run exactly keepDays old stays raw, one a second older is rolled up', () => {
  const edge = run('5', '2026-09-17T00:00:00Z', [t('UI_A', 'passed')]);
  const older = run('6', '2026-09-16T23:59:59Z', [t('UI_A', 'passed')]);
  const plan = planRetention([edge, older].map(file), [], NOW, 90);
  assert.deepEqual(plan.remove, ['2026/09/6-1-playwright.json']);
  assert.equal(plan.kept, 1);
});

test('merging into an existing aggregate never counts the same run twice', () => {
  const r1 = run('1', '2026-08-03T01:30:00Z', [t('UI_A', 'passed')]);
  const r2 = run('2', '2026-08-04T01:30:00Z', [t('UI_A', 'failed', boom)]);

  const first = planRetention([file(r1)], [], NOW, 90);
  // A publish that failed half-way leaves r1's raw file next to an aggregate that already has it.
  const second = planRetention([file(r1), file(r2)], first.aggregates, NOW, 90);

  const aug = second.aggregates[0];
  assert.deepEqual(
    aug.runs.map((r) => r.runId),
    ['1', '2']
  );
  assert.equal(aug.tests[0].runs, 2);
  assert.deepEqual(second.remove, ['2026/08/1-1-playwright.json', '2026/08/2-1-playwright.json']);

  const third = planRetention([], second.aggregates, NOW, 90);
  assert.deepEqual(third, { aggregates: [], remove: [], kept: 0 });
});

test('keeps frameworks apart and separates the same signature by category', () => {
  const pw = run('1', '2026-08-03T01:30:00Z', [t('LOGIN_01', 'failed', boom)]);
  const se = run(
    '1',
    '2026-08-03T01:30:00Z',
    [t('LOGIN_01', 'failed', { ...boom, category: 'environment' })],
    {
      framework: 'selenium'
    }
  );
  const [aug] = planRetention([file(pw), file(se)], [], NOW, 90).aggregates;
  assert.equal(aug.runs.length, 2);
  assert.deepEqual(
    aug.tests.map((x) => x.framework),
    ['playwright', 'selenium']
  );
  assert.equal(aug.errors.length, 2);
});

test('the CLI writes aggregates and a remove list, and touches nothing in the history folder', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'retention-'));
  const history = path.join(root, 'results-history');
  const write = (rel: string, body: unknown) => {
    mkdirSync(path.dirname(path.join(history, rel)), { recursive: true });
    writeFileSync(path.join(history, rel), typeof body === 'string' ? body : JSON.stringify(body));
  };
  write('2026/08/1-1-playwright.json', run('1', '2026-08-03T01:30:00Z', [t('UI_A', 'passed')]));
  write('2026/12/2-1-playwright.json', run('2', '2026-12-01T01:30:00Z', [t('UI_A', 'passed')]));
  write('latest/main-Playwright.json', run('9', '2026-08-03T01:30:00Z', [t('UI_A', 'passed')]));
  write('2026/08/broken.json', '{not json');

  assert.equal(readHistoryFiles(history).length, 2);

  const out = path.join(root, 'out');
  const list = path.join(root, 'removed.txt');
  const code = main([
    '--history',
    history,
    '--out',
    out,
    '--removed-list',
    list,
    '--now',
    NOW.toISOString()
  ]);

  assert.equal(code, 0);
  assert.equal(readFileSync(list, 'utf8'), '2026/08/1-1-playwright.json\n');
  const agg = JSON.parse(readFileSync(path.join(out, 'aggregates', '2026-08.json'), 'utf8'));
  assert.equal(agg.kind, 'monthly-aggregate');
  assert.equal(agg.runs.length, 1);
  assert.ok(
    existsSync(path.join(history, '2026/08/1-1-playwright.json')),
    'the script itself deletes nothing'
  );
  assert.ok(existsSync(path.join(history, '2026/08/broken.json')));
});

test('refuses to run on top of a damaged aggregate instead of dropping raw files', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'retention-bad-'));
  mkdirSync(path.join(root, 'aggregates'), { recursive: true });
  writeFileSync(path.join(root, 'aggregates', '2026-08.json'), '{"kind":"something-else"}');
  assert.throws(() => readAggregates(root), /not a monthly aggregate/);
});

test('rejects bad arguments', () => {
  assert.equal(main(['--history', 'x']), 2);
  assert.equal(
    main(['--history', 'x', '--out', 'y', '--removed-list', 'z', '--keep-days', '0']),
    2
  );
});
