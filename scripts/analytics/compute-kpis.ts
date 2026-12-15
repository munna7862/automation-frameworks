#!/usr/bin/env tsx
/**
 * Analytics KPIs (Sprint 12.1, US-AF-1212). Reads the normalised results history and writes
 * the data file that `docs/portal/analytics.html` draws.
 *
 *   npx tsx scripts/analytics/compute-kpis.ts --history ./gh-pages/results-history \
 *     --out docs/portal/analytics-data.json [--days 30] [--now 2026-12-16T00:00:00Z]
 *     [--a11y path/a11y-summary.json] [--security path/security-summary.json]
 *     [--quarantine-root playwright-e2e/src]
 *
 * Every input except --history is optional, and a missing or unreadable history file is
 * skipped with a warning, so the portal always gets a (possibly empty) data file.
 */
import { execFileSync } from 'child_process';
import { Dirent, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'fs';
import path from 'path';
import type { Framework, NormalizedRun, NormalizedTest } from './normalize-results';

const DAY_MS = 24 * 60 * 60 * 1000;
/** Quarantine policy: a quarantined test should be fixed or removed within this many days. */
export const QUARANTINE_POLICY_DAYS = 14;
/** A test whose flakiness index is above this is suggested for quarantine. */
export const QUARANTINE_CANDIDATE_INDEX = 0.1;
/** Fewer runs than this is too little evidence to call a test flaky. */
export const MIN_RUNS_FOR_FLAKINESS = 3;

export interface DailyPassRate {
  date: string;
  passed: number;
  failed: number;
  flaky: number;
  total: number;
  passRate: number;
}

export interface FlakinessEntry {
  id: string;
  title: string;
  framework: Framework;
  runs: number;
  flakyRuns: number;
  index: number;
}

export interface MttrIncident {
  workflow: string;
  redAt: string;
  greenAt: string | null;
  hours: number | null;
}

export interface QuarantineEntry {
  file: string;
  line: number;
  title: string;
  since: string | null;
  ageDays: number | null;
  overPolicy: boolean;
}

export interface AnalyticsData {
  schemaVersion: 1;
  generatedAt: string;
  windowDays: number;
  runCount: number;
  frameworks: Framework[];
  passRateTrend: Partial<Record<Framework, DailyPassRate[]>>;
  flakiness: FlakinessEntry[];
  quarantineCandidates: FlakinessEntry[];
  mttr: { meanHours: number | null; open: boolean; incidents: MttrIncident[] };
  slowest: { id: string; title: string; framework: Framework; avgMs: number; runs: number }[];
  topErrors: { signature: string; category: string | null; count: number; tests: number }[];
  quarantine: { policyDays: number; tests: QuarantineEntry[] };
  a11y: unknown | null;
  security: unknown | null;
}

const round = (n: number, places = 3) => Math.round(n * 10 ** places) / 10 ** places;
const isRun = (x: unknown): x is NormalizedRun =>
  typeof x === 'object' &&
  x !== null &&
  (x as NormalizedRun).schemaVersion === 1 &&
  Array.isArray((x as NormalizedRun).tests) &&
  typeof (x as NormalizedRun).startedAt === 'string';

/**
 * Every history record under `dir`, except the `latest/` copies (they duplicate a dated file) and
 * the monthly `aggregates/` that `retention.ts` writes (they are summaries, not runs).
 */
export function readHistory(dir: string): NormalizedRun[] {
  const runs: NormalizedRun[] = [];
  const seen = new Set<string>();
  const walk = (d: string) => {
    for (const entry of listDir(d)) {
      const name = entry.name;
      const full = path.join(d, name);
      if (entry.isDirectory()) {
        if (name !== 'latest' && name !== 'aggregates') walk(full);
        continue;
      }
      if (!entry.isFile()) continue;
      if (!name.endsWith('.json')) continue;
      try {
        const parsed: unknown = JSON.parse(readFileSync(full, 'utf8'));
        if (!isRun(parsed)) continue;
        const key = `${parsed.runId}-${parsed.runAttempt}-${parsed.framework}-${parsed.project}`;
        if (seen.has(key)) continue;
        seen.add(key);
        runs.push(parsed);
      } catch {
        console.warn(`::warning::Skipping unreadable history file ${full}`);
      }
    }
  };
  walk(dir);
  return runs.sort((a, b) => a.startedAt.localeCompare(b.startedAt));
}

/** Directory entries in name order; a missing or unreadable folder reads as empty. */
function listDir(dir: string): Dirent[] {
  try {
    return readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
  } catch {
    return [];
  }
}

const countable = (t: NormalizedTest) => t.status !== 'skipped';

export function passRateTrend(runs: NormalizedRun[]): AnalyticsData['passRateTrend'] {
  const byFw = new Map<Framework, Map<string, DailyPassRate>>();
  for (const run of runs) {
    const date = run.startedAt.slice(0, 10);
    const days = byFw.get(run.framework) ?? new Map<string, DailyPassRate>();
    byFw.set(run.framework, days);
    const day = days.get(date) ?? { date, passed: 0, failed: 0, flaky: 0, total: 0, passRate: 0 };
    days.set(date, day);
    for (const t of run.tests.filter(countable)) {
      day.total++;
      if (t.status === 'passed') day.passed++;
      else if (t.status === 'flaky') day.flaky++;
      else day.failed++;
    }
  }
  const out: AnalyticsData['passRateTrend'] = {};
  for (const [fw, days] of byFw) {
    out[fw] = [...days.values()]
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((d) => ({ ...d, passRate: d.total ? round((d.passed + d.flaky) / d.total) : 0 }));
  }
  return out;
}

/**
 * Flakiness index per test: runs where it was flaky (failed, then passed on retry) divided by
 * the runs where it ran, so a test that fails every time is a defect, not a flake.
 */
export function flakiness(runs: NormalizedRun[]): FlakinessEntry[] {
  const stats = new Map<string, FlakinessEntry>();
  for (const run of runs) {
    for (const t of run.tests.filter(countable)) {
      const key = `${run.framework}::${t.id}`;
      const s = stats.get(key) ?? {
        id: t.id,
        title: t.title,
        framework: run.framework,
        runs: 0,
        flakyRuns: 0,
        index: 0
      };
      s.runs++;
      if (t.status === 'flaky') s.flakyRuns++;
      stats.set(key, s);
    }
  }
  return [...stats.values()]
    .filter((s) => s.flakyRuns > 0)
    .map((s) => ({ ...s, index: round(s.flakyRuns / s.runs) }))
    .sort((a, b) => b.index - a.index || b.flakyRuns - a.flakyRuns || a.id.localeCompare(b.id));
}

/**
 * MTTR on main: for each nightly workflow, the time from the first red run to the next green
 * one. A run is red when any of its framework records has a failed test; a run that was red
 * only because of intentional bugs counts as green.
 */
export function mttr(runs: NormalizedRun[]): AnalyticsData['mttr'] {
  const nightly = runs.filter((r) => r.branch === 'main' && /nightly/i.test(r.workflow));
  const byRun = new Map<string, { workflow: string; at: string; red: boolean }>();
  for (const r of nightly) {
    const key = `${r.workflow}::${r.runId}`;
    const red = r.tests.some((t) => t.status === 'failed' && t.category !== 'intentional-bug');
    const prev = byRun.get(key);
    byRun.set(key, {
      workflow: r.workflow,
      at: prev && prev.at < r.startedAt ? prev.at : r.startedAt,
      red: (prev?.red ?? false) || red
    });
  }
  const incidents: MttrIncident[] = [];
  const byWorkflow = new Map<string, { at: string; red: boolean }[]>();
  for (const v of byRun.values()) {
    const list = byWorkflow.get(v.workflow) ?? [];
    list.push(v);
    byWorkflow.set(v.workflow, list);
  }
  for (const [workflow, list] of byWorkflow) {
    let open: MttrIncident | null = null;
    for (const r of list.sort((a, b) => a.at.localeCompare(b.at))) {
      if (r.red && !open) {
        open = { workflow, redAt: r.at, greenAt: null, hours: null };
      } else if (!r.red && open) {
        open.greenAt = r.at;
        open.hours = round((Date.parse(r.at) - Date.parse(open.redAt)) / 3_600_000, 1);
        incidents.push(open);
        open = null;
      }
    }
    if (open) incidents.push(open);
  }
  const closed = incidents.filter((i) => i.hours !== null).map((i) => i.hours as number);
  return {
    meanHours: closed.length ? round(closed.reduce((a, b) => a + b, 0) / closed.length, 1) : null,
    open: incidents.some((i) => i.greenAt === null),
    incidents: incidents.sort((a, b) => a.redAt.localeCompare(b.redAt))
  };
}

export function slowest(runs: NormalizedRun[], limit = 10): AnalyticsData['slowest'] {
  const stats = new Map<
    string,
    { id: string; title: string; framework: Framework; total: number; runs: number }
  >();
  for (const run of runs) {
    if (run.framework === 'k6') continue; // k6 entries are thresholds, not timed tests
    for (const t of run.tests.filter(countable)) {
      const key = `${run.framework}::${t.id}`;
      const s = stats.get(key) ?? {
        id: t.id,
        title: t.title,
        framework: run.framework,
        total: 0,
        runs: 0
      };
      s.total += t.durationMs;
      s.runs++;
      stats.set(key, s);
    }
  }
  return [...stats.values()]
    .map((s) => ({
      id: s.id,
      title: s.title,
      framework: s.framework,
      avgMs: Math.round(s.total / s.runs),
      runs: s.runs
    }))
    .sort((a, b) => b.avgMs - a.avgMs || a.id.localeCompare(b.id))
    .slice(0, limit);
}

export function topErrors(runs: NormalizedRun[], limit = 10): AnalyticsData['topErrors'] {
  const stats = new Map<
    string,
    { signature: string; category: string | null; count: number; tests: Set<string> }
  >();
  for (const run of runs) {
    for (const t of run.tests) {
      if (!t.errorSignature) continue;
      const s = stats.get(t.errorSignature) ?? {
        signature: t.errorSignature,
        category: t.category ?? null,
        count: 0,
        tests: new Set<string>()
      };
      s.count++;
      s.tests.add(`${run.framework}::${t.id}`);
      stats.set(t.errorSignature, s);
    }
  }
  return [...stats.values()]
    .map((s) => ({
      signature: s.signature,
      category: s.category,
      count: s.count,
      tests: s.tests.size
    }))
    .sort((a, b) => b.count - a.count || a.signature.localeCompare(b.signature))
    .slice(0, limit);
}

/** The date a line was last changed, from git blame; null outside a git checkout. */
function blameDate(file: string, line: number): string | null {
  try {
    const out = execFileSync('git', ['blame', '--porcelain', '-L', `${line},${line}`, '--', file], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore']
    });
    const ts = /^committer-time (\d+)$/m.exec(out)?.[1];
    return ts ? new Date(Number(ts) * 1000).toISOString() : null;
  } catch {
    return null;
  }
}

/** Every test title that carries `@quarantine`, with how long it has been there. */
export function scanQuarantine(
  root: string,
  now: Date,
  dateOf: (file: string, line: number) => string | null = blameDate
): QuarantineEntry[] {
  const found: QuarantineEntry[] = [];
  const walk = (d: string) => {
    for (const entry of listDir(d)) {
      const name = entry.name;
      if (name === 'node_modules') continue;
      const full = path.join(d, name);
      if (entry.isDirectory()) {
        walk(full);
        continue;
      }
      if (!entry.isFile()) continue;
      if (!/\.spec\.[jt]s$/.test(name)) continue;
      readFileSync(full, 'utf8')
        .split('\n')
        .forEach((text, i) => {
          if (!text.includes('@quarantine')) return;
          const title = /(?:test|it)(?:\.\w+)?\(\s*(['"`])(.*?)\1/.exec(text)?.[2] ?? text.trim();
          const since = dateOf(full, i + 1);
          const ageDays = since ? Math.floor((now.getTime() - Date.parse(since)) / DAY_MS) : null;
          found.push({
            file: path.relative(process.cwd(), full).split(path.sep).join('/'),
            line: i + 1,
            title,
            since,
            ageDays,
            overPolicy: ageDays !== null && ageDays > QUARANTINE_POLICY_DAYS
          });
        });
    }
  };
  walk(root);
  return found;
}

function readOptionalJson(file: string | undefined): unknown | null {
  if (!file) return null;
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    console.warn(`::warning::Optional input ${file} is missing or unreadable; leaving it out.`);
    return null;
  }
}

export interface KpiOptions {
  now?: Date;
  days?: number;
  quarantine?: QuarantineEntry[];
  a11y?: unknown | null;
  security?: unknown | null;
}

export function computeKpis(allRuns: NormalizedRun[], opts: KpiOptions = {}): AnalyticsData {
  const now = opts.now ?? new Date();
  const days = opts.days ?? 30;
  const since = now.getTime() - days * DAY_MS;
  const runs = allRuns.filter((r) => {
    const t = Date.parse(r.startedAt);
    return Number.isFinite(t) && t >= since && t <= now.getTime();
  });
  const quarantine = opts.quarantine ?? [];
  const quarantinedTitles = quarantine.map((q) => q.title);
  const flaky = flakiness(runs);
  return {
    schemaVersion: 1,
    generatedAt: now.toISOString(),
    windowDays: days,
    runCount: new Set(runs.map((r) => `${r.runId}-${r.runAttempt}`)).size,
    frameworks: [...new Set(runs.map((r) => r.framework))].sort(),
    passRateTrend: passRateTrend(runs),
    flakiness: flaky.slice(0, 25),
    quarantineCandidates: flaky.filter(
      (f) =>
        f.index > QUARANTINE_CANDIDATE_INDEX &&
        f.runs >= MIN_RUNS_FOR_FLAKINESS &&
        !quarantinedTitles.some((q) => q.includes(f.id))
    ),
    mttr: mttr(runs),
    slowest: slowest(runs),
    topErrors: topErrors(runs),
    quarantine: { policyDays: QUARANTINE_POLICY_DAYS, tests: quarantine },
    a11y: opts.a11y ?? null,
    security: opts.security ?? null
  };
}

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? process.argv[i + 1] : undefined;
}

if (require.main === module) {
  const history = arg('history');
  const out = arg('out') ?? 'docs/portal/analytics-data.json';
  if (!history) {
    console.error('Usage: compute-kpis.ts --history <dir> [--out file] [--days 30] [--now ISO]');
    process.exit(2);
  }
  const now = arg('now') ? new Date(arg('now') as string) : new Date();
  const qRoot = arg('quarantine-root') ?? 'playwright-e2e/src';
  const data = computeKpis(readHistory(history), {
    now,
    days: Number(arg('days') ?? 30),
    quarantine: scanQuarantine(qRoot, now),
    a11y: readOptionalJson(arg('a11y')),
    security: readOptionalJson(arg('security'))
  });
  mkdirSync(path.dirname(out), { recursive: true });
  writeFileSync(out, `${JSON.stringify(data, null, 2)}\n`);
  console.log(
    `Wrote ${out}: ${data.runCount} runs, ${data.flakiness.length} flaky tests, ` +
      `${data.quarantineCandidates.length} quarantine candidates, MTTR ${data.mttr.meanHours === null ? 'n/a' : `${data.mttr.meanHours} h`}.`
  );
}
