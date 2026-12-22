/**
 * Sprint 10.3 US-AF-1033: cross-framework parity matrix.
 *
 * Reads Allure result files (`*-result.json`) for Playwright, Selenium and WebdriverIO, finds the
 * parity ID (PAR-01 … PAR-12) in each test's name or tags, and prints a PAR × framework matrix:
 * ✅ every matching test passed, ❌ at least one failed or broke, ➖ no test ran it (missing or
 * skipped). With GITHUB_STEP_SUMMARY set, the matrix is appended to the job summary.
 *
 *   npx tsx scripts/parity-report.ts --playwright <dir> --selenium <dir> --wdio <dir> [--strict]
 *
 * `--strict` exits 1 when any cell is ❌ (missing cells never fail the run; they show as ➖).
 */
import * as fs from 'fs';
import * as path from 'path';

export const PARITY_IDS = Array.from(
  { length: 12 },
  (_, i) => `PAR-${String(i + 1).padStart(2, '0')}`
);

export const PARITY_SCENARIOS: Record<string, string> = {
  'PAR-01': 'Register new user',
  'PAR-02': 'Login existing user',
  'PAR-03': 'Protected route redirects anonymous user',
  'PAR-04': 'Catalog loads with books',
  'PAR-05': 'Search + open detail',
  'PAR-06': 'Add to cart',
  'PAR-07': 'Adjust quantity',
  'PAR-08': 'Checkout wizard validation errors',
  'PAR-09': 'Complete purchase + Shadow DOM order summary',
  'PAR-10': 'Order appears in history (seeded via API)',
  'PAR-11': 'Logout clears session',
  'PAR-12': 'Checkout retry under a failing payment gateway'
};

export const FRAMEWORKS = ['playwright', 'selenium', 'wdio'] as const;
export type Framework = (typeof FRAMEWORKS)[number];
export type Cell = 'pass' | 'fail' | 'none';

interface AllureResult {
  name?: string;
  fullName?: string;
  historyId?: string;
  status?: string;
  stop?: number;
  labels?: { name: string; value: string }[];
}

const PAR_PATTERN = /PAR-(\d{2})/g;

/** Parity IDs a result belongs to, from its name, full name and tag labels. */
export function parityIdsOf(result: AllureResult): string[] {
  const text = [
    result.name ?? '',
    result.fullName ?? '',
    ...(result.labels ?? []).filter((l) => l.name === 'tag').map((l) => l.value)
  ].join(' ');
  const ids = new Set<string>();
  for (const match of text.matchAll(PAR_PATTERN)) ids.add(`PAR-${match[1]}`);
  return [...ids].filter((id) => PARITY_IDS.includes(id));
}

/** Keeps the last attempt of each test, so a retried pass doesn't count as a failure. */
export function latestAttempts(results: AllureResult[]): AllureResult[] {
  const byTest = new Map<string, AllureResult>();
  for (const r of results) {
    const key = r.historyId ?? r.fullName ?? r.name ?? '';
    const seen = byTest.get(key);
    if (!seen || (r.stop ?? 0) >= (seen.stop ?? 0)) byTest.set(key, r);
  }
  return [...byTest.values()];
}

export function cellsFor(results: AllureResult[]): Record<string, Cell> {
  const cells: Record<string, Cell> = Object.fromEntries(PARITY_IDS.map((id) => [id, 'none']));
  for (const r of latestAttempts(results)) {
    const status = r.status ?? 'unknown';
    if (status === 'skipped' || status === 'unknown') continue;
    for (const id of parityIdsOf(r)) {
      if (status === 'passed') {
        if (cells[id] === 'none') cells[id] = 'pass';
      } else {
        cells[id] = 'fail';
      }
    }
  }
  return cells;
}

export function readResults(dir: string | undefined): AllureResult[] {
  if (!dir || !fs.existsSync(dir)) return [];
  const out: AllureResult[] = [];
  const walk = (d: string) => {
    for (const entry of fs.readdirSync(d, { withFileTypes: true })) {
      const full = path.join(d, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith('-result.json')) {
        try {
          out.push(JSON.parse(fs.readFileSync(full, 'utf-8')) as AllureResult);
        } catch {
          // A truncated result file is not a parity signal; skip it.
        }
      }
    }
  };
  walk(dir);
  return out;
}

const SYMBOL: Record<Cell, string> = { pass: '✅', fail: '❌', none: '➖' };

export function renderMatrix(matrix: Record<Framework, Record<string, Cell>>): string {
  const lines = [
    '### Framework parity (PAR-01 to PAR-12)',
    '',
    '| Parity ID | Scenario | Playwright | Selenium | WebdriverIO |',
    '| :--- | :--- | :---: | :---: | :---: |'
  ];
  for (const id of PARITY_IDS) {
    const row = FRAMEWORKS.map((fw) => SYMBOL[matrix[fw][id]]);
    lines.push(`| ${id} | ${PARITY_SCENARIOS[id]} | ${row.join(' | ')} |`);
  }
  const totals = FRAMEWORKS.map(
    (fw) => `${fw}: ${PARITY_IDS.filter((id) => matrix[fw][id] === 'pass').length}/12`
  );
  lines.push('', `Passing: ${totals.join(', ')}. ➖ means no test ran that scenario.`);
  return lines.join('\n') + '\n';
}

function parseArgs(argv: string[]): { dirs: Partial<Record<Framework, string>>; strict: boolean } {
  const dirs: Partial<Record<Framework, string>> = {};
  let strict = false;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--strict') strict = true;
    const fw = arg.replace(/^--/, '') as Framework;
    if (FRAMEWORKS.includes(fw)) dirs[fw] = argv[++i];
  }
  return { dirs, strict };
}

function main(): void {
  const { dirs, strict } = parseArgs(process.argv.slice(2));
  const matrix = Object.fromEntries(
    FRAMEWORKS.map((fw) => [fw, cellsFor(readResults(dirs[fw]))])
  ) as Record<Framework, Record<string, Cell>>;
  const markdown = renderMatrix(matrix);
  process.stdout.write(markdown);
  if (process.env.GITHUB_STEP_SUMMARY) {
    fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `\n${markdown}`);
  }
  const failed = FRAMEWORKS.some((fw) => PARITY_IDS.some((id) => matrix[fw][id] === 'fail'));
  if (strict && failed) process.exit(1);
}

if (require.main === module) {
  main();
}
