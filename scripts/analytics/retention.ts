#!/usr/bin/env tsx
/**
 * Results history retention (Sprint 12.1, US-AF-1211). Keeps the raw per-run files under
 * `results-history/YYYY/MM/` for 90 days and rolls anything older into one summary file per
 * month, `results-history/aggregates/YYYY-MM.json`, so gh-pages stops growing without losing
 * the long-term trend.
 *
 *   npx tsx scripts/analytics/retention.ts --history ./gh-pages/results-history \
 *     --out ./retention-out --removed-list ./retention-removed.txt [--keep-days 90] [--now ISO]
 *
 * It never deletes anything itself. It writes the updated monthly aggregates into --out (same
 * layout as the history folder) and lists the raw files to remove, relative to --history, in
 * --removed-list. `scripts/publish-gh-pages.sh` then adds the aggregates and removes those files
 * in one gh-pages commit. Each aggregate remembers which runs it already holds, so running this
 * twice, or after a publish that failed half-way, never counts a run twice. `latest/` copies,
 * unreadable files and anything that isn't a history record are left alone.
 */
import { Dirent, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'fs';
import path from 'path';
import type { Framework, NormalizedRun, NormalizedTest } from './normalize-results';

const DAY_MS = 24 * 60 * 60 * 1000;
export const DEFAULT_KEEP_DAYS = 90;
export const AGGREGATES_DIR = 'aggregates';
/** How many error signatures each monthly aggregate keeps (most frequent first). */
export const MAX_ERRORS_PER_MONTH = 50;

export interface AggregateRun {
  key: string;
  runId: string;
  runAttempt: number;
  workflow: string;
  framework: Framework;
  project: string;
  branch: string;
  event: string;
  startedAt: string;
  durationMs: number;
  passed: number;
  failed: number;
  flaky: number;
  skipped: number;
}

export interface AggregateTest {
  framework: Framework;
  id: string;
  title: string;
  runs: number;
  passed: number;
  failed: number;
  flaky: number;
  skipped: number;
  totalDurationMs: number;
}

export interface AggregateError {
  signature: string;
  category: string | null;
  count: number;
}

export interface MonthlyAggregate {
  schemaVersion: 1;
  kind: 'monthly-aggregate';
  month: string;
  runs: AggregateRun[];
  tests: AggregateTest[];
  errors: AggregateError[];
}

export interface HistoryFile {
  /** Path relative to the history folder, with forward slashes. */
  relPath: string;
  run: NormalizedRun;
}

export interface RetentionPlan {
  aggregates: MonthlyAggregate[];
  remove: string[];
  kept: number;
}

export const runKey = (r: Pick<NormalizedRun, 'runId' | 'runAttempt' | 'framework' | 'project'>) =>
  `${r.runId}-${r.runAttempt}-${r.framework}-${r.project}`;

const isRun = (x: unknown): x is NormalizedRun =>
  typeof x === 'object' &&
  x !== null &&
  (x as NormalizedRun).schemaVersion === 1 &&
  Array.isArray((x as NormalizedRun).tests) &&
  typeof (x as NormalizedRun).startedAt === 'string' &&
  !Number.isNaN(Date.parse((x as NormalizedRun).startedAt));

export const isAggregate = (x: unknown): x is MonthlyAggregate =>
  typeof x === 'object' &&
  x !== null &&
  (x as MonthlyAggregate).kind === 'monthly-aggregate' &&
  (x as MonthlyAggregate).schemaVersion === 1 &&
  typeof (x as MonthlyAggregate).month === 'string' &&
  Array.isArray((x as MonthlyAggregate).runs) &&
  Array.isArray((x as MonthlyAggregate).tests) &&
  Array.isArray((x as MonthlyAggregate).errors);

export const emptyAggregate = (month: string): MonthlyAggregate => ({
  schemaVersion: 1,
  kind: 'monthly-aggregate',
  month,
  runs: [],
  tests: [],
  errors: []
});

const count = (tests: NormalizedTest[], status: NormalizedTest['status']) =>
  tests.filter((t) => t.status === status).length;

/** Adds one run to an aggregate. Returns false (and changes nothing) when it is already there. */
export function addRun(agg: MonthlyAggregate, run: NormalizedRun): boolean {
  const key = runKey(run);
  if (agg.runs.some((r) => r.key === key)) return false;

  agg.runs.push({
    key,
    runId: run.runId,
    runAttempt: run.runAttempt,
    workflow: run.workflow,
    framework: run.framework,
    project: run.project,
    branch: run.branch,
    event: run.event,
    startedAt: run.startedAt,
    durationMs: run.durationMs,
    passed: count(run.tests, 'passed'),
    failed: count(run.tests, 'failed'),
    flaky: count(run.tests, 'flaky'),
    skipped: count(run.tests, 'skipped')
  });

  for (const t of run.tests) {
    let entry = agg.tests.find((e) => e.framework === run.framework && e.id === t.id);
    if (!entry) {
      entry = {
        framework: run.framework,
        id: t.id,
        title: t.title,
        runs: 0,
        passed: 0,
        failed: 0,
        flaky: 0,
        skipped: 0,
        totalDurationMs: 0
      };
      agg.tests.push(entry);
    }
    entry.runs += 1;
    entry[t.status] += 1;
    entry.totalDurationMs += t.durationMs || 0;

    if (t.errorSignature && (t.status === 'failed' || t.status === 'flaky')) {
      const category = t.category ?? null;
      const err = agg.errors.find(
        (e) => e.signature === t.errorSignature && e.category === category
      );
      if (err) err.count += 1;
      else agg.errors.push({ signature: t.errorSignature, category, count: 1 });
    }
  }
  return true;
}

/** Stable order so a re-run that adds nothing writes a byte-identical file. */
export function tidy(agg: MonthlyAggregate): MonthlyAggregate {
  agg.runs.sort((a, b) => a.startedAt.localeCompare(b.startedAt) || a.key.localeCompare(b.key));
  agg.tests.sort((a, b) => a.framework.localeCompare(b.framework) || a.id.localeCompare(b.id));
  agg.errors.sort((a, b) => b.count - a.count || a.signature.localeCompare(b.signature));
  agg.errors = agg.errors.slice(0, MAX_ERRORS_PER_MONTH);
  return agg;
}

const monthOf = (iso: string) => new Date(iso).toISOString().slice(0, 7);

/**
 * Decides what to roll up. Raw files whose run started more than `keepDays` before `now` go into
 * their month's aggregate (merged with what that aggregate already holds) and onto the remove
 * list; everything newer stays as it is.
 */
export function planRetention(
  files: HistoryFile[],
  existing: MonthlyAggregate[],
  now: Date,
  keepDays = DEFAULT_KEEP_DAYS
): RetentionPlan {
  const cutoff = now.getTime() - keepDays * DAY_MS;
  const byMonth = new Map<string, MonthlyAggregate>();
  const changed = new Set<string>();
  for (const agg of existing) byMonth.set(agg.month, structuredClone(agg));

  const remove: string[] = [];
  let kept = 0;
  for (const file of [...files].sort((a, b) => a.relPath.localeCompare(b.relPath))) {
    if (Date.parse(file.run.startedAt) >= cutoff) {
      kept += 1;
      continue;
    }
    const month = monthOf(file.run.startedAt);
    let agg = byMonth.get(month);
    if (!agg) {
      agg = emptyAggregate(month);
      byMonth.set(month, agg);
    }
    if (addRun(agg, file.run)) changed.add(month);
    // Already counted (an earlier run of this script) or just added: either way the raw file
    // is now covered by the aggregate and can go.
    remove.push(file.relPath);
    changed.add(month);
  }

  const aggregates = [...changed].sort().map((m) => tidy(byMonth.get(m) as MonthlyAggregate));
  return { aggregates, remove: remove.sort(), kept };
}

function listDir(dir: string): Dirent[] {
  try {
    return readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
  } catch {
    return [];
  }
}

/** Raw history records only: dated `YYYY/MM/*.json` files, not `latest/` or `aggregates/`. */
export function readHistoryFiles(dir: string): HistoryFile[] {
  const files: HistoryFile[] = [];
  for (const year of listDir(dir)) {
    if (!year.isDirectory() || !/^\d{4}$/.test(year.name)) continue;
    for (const month of listDir(path.join(dir, year.name))) {
      if (!month.isDirectory() || !/^\d{2}$/.test(month.name)) continue;
      for (const f of listDir(path.join(dir, year.name, month.name))) {
        if (!f.isFile() || !f.name.endsWith('.json')) continue;
        const relPath = `${year.name}/${month.name}/${f.name}`;
        try {
          const parsed: unknown = JSON.parse(readFileSync(path.join(dir, relPath), 'utf8'));
          if (isRun(parsed)) files.push({ relPath, run: parsed });
          else console.warn(`::warning::Leaving ${relPath} alone: not a history record.`);
        } catch {
          console.warn(`::warning::Leaving ${relPath} alone: could not read it.`);
        }
      }
    }
  }
  return files;
}

export function readAggregates(dir: string): MonthlyAggregate[] {
  const out: MonthlyAggregate[] = [];
  for (const f of listDir(path.join(dir, AGGREGATES_DIR))) {
    if (!f.isFile() || !/^\d{4}-\d{2}\.json$/.test(f.name)) continue;
    const full = path.join(dir, AGGREGATES_DIR, f.name);
    let parsed: unknown;
    try {
      parsed = JSON.parse(readFileSync(full, 'utf8'));
    } catch {
      parsed = undefined;
    }
    // A broken aggregate would make us drop raw files into a summary we can't merge with, so stop.
    if (!isAggregate(parsed) || `${parsed.month}.json` !== f.name) {
      throw new Error(
        `${AGGREGATES_DIR}/${f.name} is not a monthly aggregate; fix or remove it first.`
      );
    }
    out.push(parsed);
  }
  return out;
}

function arg(argv: string[], name: string): string | undefined {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 ? argv[i + 1] : undefined;
}

export function main(argv = process.argv.slice(2)): number {
  const history = arg(argv, 'history');
  const out = arg(argv, 'out');
  const removedList = arg(argv, 'removed-list');
  if (!history || !out || !removedList) {
    console.error(
      'Usage: retention.ts --history <dir> --out <dir> --removed-list <file> [--keep-days 90] [--now ISO]'
    );
    return 2;
  }
  const keepDays = Number(arg(argv, 'keep-days') ?? DEFAULT_KEEP_DAYS);
  const now = new Date(arg(argv, 'now') ?? Date.now());
  if (!Number.isInteger(keepDays) || keepDays < 1 || Number.isNaN(now.getTime())) {
    console.error('--keep-days must be a whole number of days (1 or more) and --now a valid date.');
    return 2;
  }

  const plan = planRetention(readHistoryFiles(history), readAggregates(history), now, keepDays);

  mkdirSync(path.join(out, AGGREGATES_DIR), { recursive: true });
  for (const agg of plan.aggregates) {
    writeFileSync(
      path.join(out, AGGREGATES_DIR, `${agg.month}.json`),
      `${JSON.stringify(agg, null, 2)}\n`
    );
  }
  mkdirSync(path.dirname(path.resolve(removedList)), { recursive: true });
  writeFileSync(removedList, plan.remove.map((p) => `${p}\n`).join(''));

  const months = plan.aggregates.map((a) => a.month).join(', ') || 'none';
  console.log(
    `Retention (${keepDays} days before ${now.toISOString()}): rolling up ${plan.remove.length} raw file(s), ` +
      `keeping ${plan.kept}. Months updated: ${months}.`
  );
  return 0;
}

if (require.main === module) process.exit(main());
