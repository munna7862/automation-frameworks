import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildComment, COMMENT_MARKER } from './pr-comment';
import type { NormalizedRun, NormalizedTest, TestStatus } from './normalize-results';

const t = (
  id: string,
  status: TestStatus,
  extra: Partial<NormalizedTest> = {}
): NormalizedTest => ({
  id,
  title: `${id} synthetic | title`,
  file: `tests/${id}.spec.ts`,
  status,
  retries: 0,
  durationMs: 1500,
  ...extra
});
const run = (tests: NormalizedTest[], extra: Partial<NormalizedRun> = {}): NormalizedRun => ({
  schemaVersion: 1,
  runId: '1',
  runAttempt: 1,
  workflow: 'PR Quality Gate',
  framework: 'playwright',
  project: 'chrome',
  targetEnv: 'DOCKER',
  commit: 'abc1234',
  branch: 'feature',
  event: 'pull_request',
  startedAt: '2026-12-15T10:00:00Z',
  durationMs: 30000,
  tests,
  ...extra
});

const baseline = run([t('UI-01', 'passed'), t('UI-02', 'failed'), t('UI-02', 'passed')], {
  commit: 'def5678',
  branch: 'main',
  startedAt: '2026-12-15T03:00:00Z'
});

test('pr comment: table per job, only new failures listed, burn-in repeats counted once', () => {
  const body = buildComment({
    current: [
      {
        label: 'Smoke',
        run: run([
          t('UI-01', 'failed', {
            errorSignature: 'expect(received).toBe(expected)',
            category: 'product-defect'
          }),
          t('UI-02', 'failed'),
          t('UI-03', 'flaky'),
          t('UI-04', 'skipped')
        ])
      },
      {
        label: 'Burn-in',
        run: run([t('UI-01', 'failed'), t('UI-01', 'failed'), t('UI-05', 'passed')])
      },
      { label: 'Security baseline', run: null }
    ],
    baseline,
    jobs: [
      { label: 'Static Quality', result: 'success' },
      { label: 'Smoke', result: 'failure' }
    ],
    runUrl: 'https://github.com/o/r/actions/runs/1'
  });
  assert.ok(body.startsWith(`${COMMENT_MARKER}\n`));
  assert.match(body, /✅ Static Quality: success · ❌ Smoke: failure/);
  assert.match(body, /\| Smoke \| 0 \| 2 \| 1 \| 1 \| 30 s \|/);
  assert.match(body, /\| Burn-in \| 1 \| 2 \| 0 \| 0 \| 30 s \|/);
  assert.match(body, /\| Security baseline \| – \| – \| – \| – \| did not run \|/);
  assert.match(body, /nightly `def5678`, 2026-12-15 03:00 UTC/);
  // UI-01 is new (passes on main) and listed once with both jobs; UI-02 already fails on main.
  assert.equal(body.match(/`UI-01` UI-01 synthetic title/g)?.length, 1);
  assert.match(
    body,
    /\| Smoke, Burn-in \| product-defect \| `expect\(received\)\.toBe\(expected\)` \|/
  );
  assert.doesNotMatch(body, /`UI-02` UI-02/);
  assert.match(body, /1 other failing test also fails on the main nightly\./);
  assert.match(body, /\*\*Flaky\*\* \(passed on retry\): `UI-03`/);
  assert.match(body, /\[Workflow run\]\(https:\/\/github\.com\/o\/r\/actions\/runs\/1\)/);
});

test('pr comment: all green, and no baseline yet', () => {
  const green = buildComment({
    current: [{ label: 'Smoke', run: run([t('UI-01', 'passed')]) }],
    baseline
  });
  assert.match(green, /New failures vs `main`\*\* \(nightly `def5678`.*\n+None\./);
  assert.doesNotMatch(green, /\*\*Flaky\*\*/);
  const noBase = buildComment({
    current: [{ label: 'Smoke', run: run([t('UI-09', 'failed')]) }],
    baseline: null
  });
  assert.match(noBase, /no main nightly baseline is published yet/);
  assert.match(noBase, /`UI-09`/);
});
