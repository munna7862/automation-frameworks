#!/usr/bin/env node
/**
 * Sprint 10.3 US-AF-1033: summarises framework-benchmark.yml timings (median of the runs per
 * framework) and counts lines of test code per parity scenario, then prints a Markdown table.
 *
 *   node scripts/benchmark-summary.js <dir-with-timing-json> [repo-root]
 *
 * Lines per scenario: non-blank, non-comment lines of each PAR-tagged test body (from its
 * test()/it() call to the matching close), divided by the parity IDs those tests cover.
 * Page objects and helpers are not counted, so the number reflects spec readability only.
 */
'use strict';
const fs = require('fs');
const path = require('path');

const SPEC_DIRS = {
  playwright: 'playwright-e2e/src/tests/ui',
  selenium: 'selenium-e2e/src/tests/ui',
  wdio: 'wdio-e2e/src/tests/ui'
};

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function listSpecs(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) return listSpecs(full);
    return e.name.endsWith('.spec.ts') ? [full] : [];
  });
}

/** Lines of each test body whose call line (or the next 3 lines) names a PAR ID. */
function parityLines(source) {
  const lines = source.split('\n');
  const ids = new Set();
  let total = 0;
  for (let i = 0; i < lines.length; i++) {
    if (!/^\s*(it|test)\(/.test(lines[i])) continue;
    const head = lines.slice(i, i + 4).join(' ');
    const found = head.match(/PAR-\d{2}/g);
    if (!found) continue;
    found.forEach((id) => ids.add(id));
    // Count braces from the test function itself, not from an options object such as { tag }.
    let bodyStart = i;
    while (bodyStart < lines.length && !/=>\s*\{|function\s*\(/.test(lines[bodyStart])) bodyStart++;
    let depth = 0;
    let opened = false;
    for (let j = i; j < lines.length; j++) {
      const code = lines[j].replace(/(['"`])(?:\\.|(?!\1).)*\1/g, '');
      for (const ch of j < bodyStart ? '' : code) {
        if (ch === '{') {
          depth++;
          opened = true;
        } else if (ch === '}') depth--;
      }
      const trimmed = lines[j].trim();
      if (trimmed && !trimmed.startsWith('//') && !trimmed.startsWith('*')) total++;
      if (opened && depth <= 0) break;
    }
  }
  return { ids, total };
}

function locPerScenario(root, framework) {
  const all = new Set();
  let total = 0;
  for (const file of listSpecs(path.join(root, SPEC_DIRS[framework]))) {
    const { ids, total: lines } = parityLines(fs.readFileSync(file, 'utf-8'));
    ids.forEach((id) => all.add(id));
    total += lines;
  }
  return { scenarios: all.size, perScenario: all.size ? total / all.size : 0 };
}

function main() {
  const dir = process.argv[2] || 'bench';
  const root = process.argv[3] || process.cwd();
  const runs = fs.existsSync(dir)
    ? fs
        .readdirSync(dir)
        .filter((f) => f.endsWith('.json'))
        .map((f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf-8')))
    : [];
  const rows = ['playwright', 'selenium', 'wdio'].map((fw) => {
    const mine = runs.filter((r) => r.framework === fw);
    const green = mine.filter((r) => r.exitCode === 0);
    const wall = green.length ? median(green.map((r) => r.wallSeconds)) : NaN;
    const startup = green.length ? median(green.map((r) => r.startupSeconds)) : NaN;
    const tests = green.length ? median(green.map((r) => r.tests)) : NaN;
    const loc = locPerScenario(root, fw);
    return { fw, runs: mine.length, green: green.length, wall, startup, tests, loc };
  });
  const f = (n, d = 1) => (Number.isFinite(n) ? n.toFixed(d) : 'n/a');
  const out = [
    '### Framework benchmark: parity set, DOCKER, 4 workers each, median of green runs',
    '',
    '| Framework | Green runs | Parity tests | Wall time (s) | Mean per test (s) | Start-up, no tests (s) | Parity scenarios | Spec lines per scenario |',
    '| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |',
    ...rows.map(
      (r) =>
        `| ${r.fw} | ${r.green}/${r.runs} | ${f(r.tests, 0)} | ${f(r.wall)} | ${f(r.wall / r.tests, 2)} | ${f(r.startup)} | ${r.loc.scenarios} | ${f(r.loc.perScenario, 0)} |`
    ),
    ''
  ];
  process.stdout.write(out.join('\n') + '\n');
}

main();
