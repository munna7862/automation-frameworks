#!/usr/bin/env tsx
/**
 * Sticky PR results comment (Sprint 12.1, US-AF-1214). Builds the Markdown body from the
 * PR gate's normalised results and compares them with the latest main nightly.
 *
 *   npx tsx scripts/analytics/pr-comment.ts --current smoke=/tmp/smoke.json \
 *     --current burn-in=/tmp/burn-in.json --baseline ./latest-main.json \
 *     [--job "Static Quality=success"] [--run-url https://…] --out /tmp/comment.md
 *
 * A missing current or baseline file is reported in the comment rather than failing, so the
 * comment still says what ran.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'fs';
import { dirname } from 'path';
import type { NormalizedRun, NormalizedTest } from './normalize-results';

/** First line of the comment; the workflow finds and updates the comment by it. */
export const COMMENT_MARKER = '<!-- test-results -->';
const MAX_LISTED = 15;

export interface CurrentResult {
  label: string;
  run: NormalizedRun | null;
}

export interface JobOutcome {
  label: string;
  result: string;
}

export interface CommentInput {
  current: CurrentResult[];
  baseline: NormalizedRun | null;
  jobs?: JobOutcome[];
  runUrl?: string;
}

const ICONS: Record<string, string> = {
  success: '✅',
  failure: '❌',
  cancelled: '⏹️',
  skipped: '⏭️'
};

/** Markdown table cells can't hold pipes, backticks or newlines from test titles. */
const cell = (text: string) =>
  text
    .replace(/[|`\r\n]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
const seconds = (ms: number) => `${Math.round(ms / 100) / 10} s`;

function counts(tests: NormalizedTest[]) {
  const c = { passed: 0, failed: 0, flaky: 0, skipped: 0, durationMs: 0 };
  for (const t of tests) {
    c[t.status]++;
    c.durationMs += t.durationMs;
  }
  return c;
}

/** Status of each test id on main: failed beats flaky beats passed, so "already failing" is accurate. */
function baselineStatus(baseline: NormalizedRun): Map<string, NormalizedTest['status']> {
  const rank = { skipped: 0, passed: 1, flaky: 2, failed: 3 } as const;
  const map = new Map<string, NormalizedTest['status']>();
  for (const t of baseline.tests) {
    const prev = map.get(t.id);
    if (!prev || rank[t.status] > rank[prev]) map.set(t.id, t.status);
  }
  return map;
}

export function buildComment(input: CommentInput): string {
  const lines: string[] = [COMMENT_MARKER, '### 🧪 Test results', ''];

  if (input.jobs?.length) {
    lines.push(
      input.jobs
        .map((j) => `${ICONS[j.result] ?? '❔'} ${cell(j.label)}: ${cell(j.result)}`)
        .join(' · '),
      ''
    );
  }

  lines.push(
    '| Job | Passed | Failed | Flaky | Skipped | Duration |',
    '| :--- | ---: | ---: | ---: | ---: | ---: |'
  );
  for (const { label, run } of input.current) {
    if (!run) {
      lines.push(`| ${cell(label)} | – | – | – | – | did not run |`);
      continue;
    }
    const c = counts(run.tests);
    lines.push(
      `| ${cell(label)} | ${c.passed} | ${c.failed} | ${c.flaky} | ${c.skipped} | ${seconds(run.durationMs || c.durationMs)} |`
    );
  }
  lines.push('');

  // Each failing test once, even when the burn-in repeated it.
  const failing = new Map<string, { test: NormalizedTest; jobs: Set<string> }>();
  const flaky = new Map<string, { test: NormalizedTest; jobs: Set<string> }>();
  for (const { label, run } of input.current) {
    for (const t of run?.tests ?? []) {
      const target = t.status === 'failed' ? failing : t.status === 'flaky' ? flaky : null;
      if (!target) continue;
      const entry = target.get(t.id) ?? { test: t, jobs: new Set<string>() };
      entry.jobs.add(label);
      target.set(t.id, entry);
    }
  }

  if (!input.baseline) {
    lines.push(
      '**New failures vs `main`:** no main nightly baseline is published yet, so every failure is listed.'
    );
  } else {
    const b = input.baseline;
    lines.push(
      `**New failures vs \`main\`** (nightly \`${cell(b.commit)}\`, ${b.startedAt.slice(0, 16).replace('T', ' ')} UTC):`
    );
  }
  const onMain = input.baseline ? baselineStatus(input.baseline) : new Map();
  const newFailures = [...failing.values()].filter((f) => onMain.get(f.test.id) !== 'failed');
  const alsoOnMain = failing.size - newFailures.length;
  if (!newFailures.length) lines.push('', 'None.');
  if (newFailures.length) {
    lines.push('', '| Test | Job | Category | Error |', '| :--- | :--- | :--- | :--- |');
    for (const { test, jobs } of newFailures.slice(0, MAX_LISTED)) {
      lines.push(
        `| \`${cell(test.id)}\` ${cell(test.title)} | ${[...jobs].map(cell).join(', ')} | ${cell(test.category ?? 'unclassified')} | ${test.errorSignature ? `\`${cell(test.errorSignature).slice(0, 120)}\`` : ''} |`
      );
    }
    if (newFailures.length > MAX_LISTED)
      lines.push('', `…and ${newFailures.length - MAX_LISTED} more.`);
  }
  if (alsoOnMain) {
    lines.push(
      '',
      `${alsoOnMain} other failing test${alsoOnMain === 1 ? ' also fails' : 's also fail'} on the main nightly.`
    );
  }
  if (flaky.size) {
    const names = [...flaky.values()]
      .slice(0, MAX_LISTED)
      .map(({ test }) => `\`${cell(test.id)}\``);
    lines.push(
      '',
      `**Flaky** (passed on retry): ${names.join(', ')}${flaky.size > MAX_LISTED ? ', …' : ''}`
    );
  }

  if (input.runUrl) {
    lines.push(
      '',
      `[Workflow run](${input.runUrl}) · Monocart reports are in the \`pr-gate-smoke-artifacts\` and \`pr-gate-burn-in-artifacts\` artifacts.`
    );
  }
  return `${lines.join('\n').replace(/\n{3,}/g, '\n\n')}\n`;
}

function readRun(file: string | undefined): NormalizedRun | null {
  if (!file) return null;
  try {
    const parsed = JSON.parse(readFileSync(file, 'utf8')) as NormalizedRun;
    return parsed && Array.isArray(parsed.tests) ? parsed : null;
  } catch {
    return null;
  }
}

function args(name: string): string[] {
  const out: string[] = [];
  process.argv.forEach((a, i) => {
    if (a === `--${name}` && process.argv[i + 1] !== undefined) out.push(process.argv[i + 1]);
  });
  return out;
}

function split(pair: string): [string, string] {
  const i = pair.indexOf('=');
  return i === -1 ? [pair, ''] : [pair.slice(0, i), pair.slice(i + 1)];
}

if (require.main === module) {
  const body = buildComment({
    current: args('current').map((p) => {
      const [label, file] = split(p);
      return { label, run: readRun(file) };
    }),
    baseline: readRun(args('baseline')[0]),
    jobs: args('job').map((p) => {
      const [label, result] = split(p);
      return { label, result };
    }),
    runUrl: args('run-url')[0]
  });
  const out = args('out')[0];
  if (out) {
    // When smoke and burn-in were skipped, nothing has created the output folder yet.
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, body);
  } else process.stdout.write(body);
}
