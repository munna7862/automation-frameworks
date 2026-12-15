#!/usr/bin/env node
/**
 * Merges the per-test a11y scan files written by the a11y fixture
 * (reports/a11y/scans/*.json) into reports/a11y/a11y-summary.json:
 * violations per page and per rule, for the portal trend (Sprint 12.1).
 *
 * Usage: node scripts/merge-a11y-summary.js
 */
const fs = require('fs');
const path = require('path');

const reportsDir = path.resolve(__dirname, '../reports/a11y');
const scansDir = path.join(reportsDir, 'scans');
const outFile = path.join(reportsDir, 'a11y-summary.json');

if (!fs.existsSync(scansDir)) {
  console.log(`No a11y scans found in ${scansDir}; nothing to merge.`);
  process.exit(0);
}

const byPage = {};
const byRule = {};
let scans = 0;

for (const file of fs.readdirSync(scansDir).filter((f) => f.endsWith('.json'))) {
  const entry = JSON.parse(fs.readFileSync(path.join(scansDir, file), 'utf8'));
  for (const scan of entry.scans) {
    scans += 1;
    const page = (byPage[scan.page] ??= { scans: 0, violations: 0, rules: {} });
    page.scans += 1;
    for (const v of scan.violations) {
      page.violations += v.nodes;
      page.rules[v.rule] = (page.rules[v.rule] ?? 0) + v.nodes;
      const rule = (byRule[v.rule] ??= { impact: v.impact, nodes: 0, pages: [] });
      rule.nodes += v.nodes;
      if (!rule.pages.includes(scan.page)) rule.pages.push(scan.page);
    }
  }
}

const summary = {
  generatedAt: new Date().toISOString(),
  scans,
  pages: byPage,
  rules: byRule
};
fs.writeFileSync(outFile, JSON.stringify(summary, null, 2));
console.log(
  `a11y summary: ${scans} scan(s), ${Object.keys(byRule).length} rule(s) violated -> ${outFile}`
);
