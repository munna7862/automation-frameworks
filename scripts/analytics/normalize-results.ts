#!/usr/bin/env tsx
/**
 * Results normaliser (Sprint 12.1, US-AF-1211). Turns one framework's raw results into the
 * shared history record that `compute-kpis.ts` and `pr-comment.ts` read.
 *
 *   npx tsx scripts/analytics/normalize-results.ts --framework playwright \
 *     --input playwright-e2e/test-results/results.json --out /tmp/norm.json
 *
 * Frameworks: playwright (JSON reporter file, or an Allure results folder), selenium | wdio |
 * mobile (Allure results folder),
 * k6 (`--summary-export` JSON; each threshold is one entry).
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'fs';
import path from 'path';
import { classify, FailureCategory } from './classify';
import { catalogId, errorSignature, stripAnsi } from './signature';

export type TestStatus = 'passed' | 'failed' | 'flaky' | 'skipped';
export type Framework = 'playwright' | 'selenium' | 'wdio' | 'mobile' | 'k6';

export interface NormalizedTest {
  id: string;
  title: string;
  file: string;
  status: TestStatus;
  retries: number;
  durationMs: number;
  errorSignature?: string;
  category?: FailureCategory;
}

export interface NormalizedRun {
  schemaVersion: 1;
  runId: string;
  runAttempt: number;
  workflow: string;
  framework: Framework;
  project: string;
  targetEnv: string;
  commit: string;
  branch: string;
  event: string;
  startedAt: string;
  durationMs: number;
  tests: NormalizedTest[];
}

/** Fields that come from the CI environment rather than the results file. */
export type RunMeta = Omit<
  NormalizedRun,
  'schemaVersion' | 'framework' | 'tests' | 'durationMs' | 'startedAt'
> &
  Partial<Pick<NormalizedRun, 'startedAt' | 'durationMs'>>;

export function metaFromEnv(env: NodeJS.ProcessEnv = process.env, project = 'default'): RunMeta {
  return {
    runId: env.GITHUB_RUN_ID ?? 'local',
    runAttempt: Number(env.GITHUB_RUN_ATTEMPT ?? 1),
    workflow: env.GITHUB_WORKFLOW ?? 'local',
    project,
    targetEnv: env.TARGET_ENV ?? env.ENV ?? 'LOCAL',
    commit: (env.GITHUB_SHA ?? 'local').slice(0, 7),
    branch: env.GITHUB_HEAD_REF || env.GITHUB_REF_NAME || 'local',
    event: env.GITHUB_EVENT_NAME ?? 'local'
  };
}

function finish(
  framework: Framework,
  meta: RunMeta,
  tests: NormalizedTest[],
  startedAt: string,
  durationMs: number
): NormalizedRun {
  return {
    schemaVersion: 1,
    ...meta,
    framework,
    startedAt: meta.startedAt ?? startedAt,
    durationMs: meta.durationMs ?? durationMs,
    tests
  };
}

// ---------------------------------------------------------------- Playwright JSON reporter

interface PwResult {
  status: string;
  retry: number;
  duration: number;
  startTime?: string;
  error?: { message?: string; stack?: string };
  errors?: Array<{ message?: string }>;
}
interface PwTest {
  projectName: string;
  status: string; // expected | unexpected | flaky | skipped
  expectedStatus: string;
  annotations?: Array<{ type: string }>;
  results: PwResult[];
}
interface PwSpec {
  title: string;
  file: string;
  tests: PwTest[];
}
interface PwSuite {
  title: string;
  file?: string;
  specs?: PwSpec[];
  suites?: PwSuite[];
}
interface PwReport {
  suites: PwSuite[];
  stats?: { startTime?: string; duration?: number };
}

function walkSpecs(suites: PwSuite[] | undefined, out: PwSpec[] = []): PwSpec[] {
  for (const suite of suites ?? []) {
    out.push(...(suite.specs ?? []));
    walkSpecs(suite.suites, out);
  }
  return out;
}

export function fromPlaywright(report: PwReport, meta: RunMeta, project?: string): NormalizedRun {
  const tests: NormalizedTest[] = [];
  for (const spec of walkSpecs(report.suites)) {
    for (const t of spec.tests) {
      if (project && t.projectName !== project) continue;
      const last = t.results[t.results.length - 1];
      const firstFailure = t.results.find((r) => r.status !== 'passed' && r.status !== 'skipped');
      const message = firstFailure?.error?.message ?? firstFailure?.errors?.[0]?.message ?? '';
      const intentionalBug =
        t.expectedStatus === 'failed' ||
        (t.annotations ?? []).some((a) => a.type === 'intentional-bug' || a.type === 'fail');
      let status: TestStatus;
      if (t.status === 'skipped') status = 'skipped';
      else if (t.status === 'flaky') status = 'flaky';
      else if (t.status === 'expected') status = 'passed';
      else status = 'failed';
      const hasError = status === 'failed' || status === 'flaky';
      tests.push({
        id: catalogId(spec.title, spec.file),
        title: spec.title,
        file: spec.file,
        status,
        retries: Math.max(0, t.results.length - 1),
        durationMs: Math.round(t.results.reduce((sum, r) => sum + (r.duration ?? 0), 0)),
        errorSignature: hasError ? errorSignature(message) : undefined,
        category: hasError
          ? classify({ error: stripAnsi(message), intentionalBug })
          : intentionalBug && last?.status === 'failed'
            ? 'intentional-bug'
            : undefined
      });
    }
  }
  return finish(
    'playwright',
    meta,
    tests,
    report.stats?.startTime ?? new Date().toISOString(),
    Math.round(report.stats?.duration ?? 0)
  );
}

// ---------------------------------------------------------------- Allure results (Selenium, WDIO, Mobile)

interface AllureResult {
  name: string;
  fullName?: string;
  historyId?: string;
  status: 'passed' | 'failed' | 'broken' | 'skipped' | 'unknown';
  statusDetails?: { message?: string; trace?: string };
  start?: number;
  stop?: number;
  labels?: Array<{ name: string; value: string }>;
}

export function fromAllure(
  results: AllureResult[],
  framework: Framework,
  meta: RunMeta
): NormalizedRun {
  // Retries of one test share a historyId; keep them in start order.
  const groups = new Map<string, AllureResult[]>();
  for (const r of results) {
    const key = r.historyId ?? r.fullName ?? r.name;
    groups.set(key, [...(groups.get(key) ?? []), r]);
  }
  const tests: NormalizedTest[] = [];
  let first = Number.POSITIVE_INFINITY;
  let last = 0;
  for (const attempts of groups.values()) {
    attempts.sort((a, b) => (a.start ?? 0) - (b.start ?? 0));
    const final = attempts[attempts.length - 1];
    const failedAttempt = attempts.find((a) => a.status === 'failed' || a.status === 'broken');
    const label = (n: string) => final.labels?.find((l) => l.name === n)?.value;
    const file = label('testSource') ?? label('package') ?? label('suite') ?? '';
    let status: TestStatus;
    if (final.status === 'skipped' || final.status === 'unknown') status = 'skipped';
    else if (final.status === 'passed') status = failedAttempt ? 'flaky' : 'passed';
    else status = 'failed';
    const message = [failedAttempt?.statusDetails?.message, failedAttempt?.statusDetails?.trace]
      .filter(Boolean)
      .join('\n');
    const intentionalBug = (final.labels ?? []).some(
      (l) => l.name === 'tag' && /intentional-bug/i.test(l.value)
    );
    for (const a of attempts) {
      if (a.start) first = Math.min(first, a.start);
      if (a.stop) last = Math.max(last, a.stop);
    }
    const hasError = status === 'failed' || status === 'flaky';
    tests.push({
      id: catalogId(final.name, file),
      title: final.name,
      file,
      status,
      retries: attempts.length - 1,
      durationMs: attempts.reduce((s, a) => s + Math.max(0, (a.stop ?? 0) - (a.start ?? 0)), 0),
      errorSignature: hasError ? errorSignature(failedAttempt?.statusDetails?.message) : undefined,
      category: hasError ? classify({ error: message, intentionalBug }) : undefined
    });
  }
  const startedAt = Number.isFinite(first)
    ? new Date(first).toISOString()
    : new Date().toISOString();
  return finish(framework, meta, tests, startedAt, Number.isFinite(first) ? last - first : 0);
}

export function readAllureDir(dir: string): AllureResult[] {
  return readdirSync(dir)
    .filter((f) => f.endsWith('-result.json'))
    .map((f) => JSON.parse(readFileSync(path.join(dir, f), 'utf8')) as Partial<AllureResult>)
    .filter((r): r is AllureResult => typeof r.name === 'string' && typeof r.status === 'string');
}

// ---------------------------------------------------------------- k6 summary export

interface K6Summary {
  metrics: Record<string, { thresholds?: Record<string, boolean | { ok: boolean }> }>;
  state?: { testRunDurationMs?: number };
}

/**
 * Each threshold becomes one entry, id `k6::<metric>{<tags>}::<expression>`. In a
 * `--summary-export` file `true` means the threshold was crossed; in a handleSummary file
 * the value is `{ ok }`.
 */
export function fromK6(summary: K6Summary, meta: RunMeta, scenarioFile = 'k6'): NormalizedRun {
  const tests: NormalizedTest[] = [];
  for (const [metric, data] of Object.entries(summary.metrics ?? {})) {
    for (const [expr, value] of Object.entries(data.thresholds ?? {})) {
      const crossed = typeof value === 'boolean' ? value : !value.ok;
      const title = `${metric} ${expr}`;
      tests.push({
        id: `k6::${metric}::${expr}`,
        title,
        file: scenarioFile,
        status: crossed ? 'failed' : 'passed',
        retries: 0,
        durationMs: 0,
        errorSignature: crossed ? errorSignature(`threshold crossed: ${title}`) : undefined,
        category: crossed ? 'product-defect' : undefined
      });
    }
  }
  return finish('k6', meta, tests, new Date().toISOString(), summary.state?.testRunDurationMs ?? 0);
}

// ---------------------------------------------------------------- CLI

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

export function normalize(framework: Framework, input: string, meta: RunMeta): NormalizedRun {
  // Playwright gives either its JSON reporter file or, in the reusable workflow, the
  // consolidated Allure results folder (allure-playwright); anything but a .json file is a folder.
  if (framework === 'playwright' && input.endsWith('.json')) {
    return fromPlaywright(
      JSON.parse(readFileSync(input, 'utf8')),
      meta,
      meta.project === 'default' ? undefined : meta.project
    );
  }
  if (framework === 'k6') {
    return fromK6(JSON.parse(readFileSync(input, 'utf8')), meta, path.basename(input));
  }
  return fromAllure(readAllureDir(input), framework, meta);
}

function main(): void {
  const framework = arg('framework') as Framework | undefined;
  const input = arg('input');
  const out = arg('out');
  if (!framework || !input || !out) {
    console.error(
      'Usage: normalize-results.ts --framework <playwright|selenium|wdio|mobile|k6> --input <file|dir> --out <file> [--project chrome]'
    );
    process.exit(2);
  }
  if (!existsSync(input)) {
    // Contract: never fail the job; a missing input means the tests did not run.
    console.warn(`normalize-results: ${input} not found, nothing to normalise`);
    return;
  }
  const run = normalize(framework, input, metaFromEnv(process.env, arg('project') ?? 'default'));
  mkdirSync(path.dirname(out), { recursive: true });
  writeFileSync(out, JSON.stringify(run, null, 2));
  const count = (s: TestStatus) => run.tests.filter((t) => t.status === s).length;
  console.log(
    `normalize-results: ${framework} ${run.tests.length} tests (passed ${count('passed')}, failed ${count('failed')}, flaky ${count('flaky')}, skipped ${count('skipped')}) -> ${out}`
  );
}

if (require.main === module) main();
