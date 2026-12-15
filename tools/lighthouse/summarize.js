#!/usr/bin/env node
/**
 * Prints each audited URL's category scores and the audits that cost points,
 * from the Lighthouse JSON reports in reports/lighthouse, to stdout and (in CI)
 * the job's step summary. Usage: node summarize.js [reportsDir]
 */
const fs = require('fs');
const path = require('path');

const dir = path.resolve(__dirname, process.argv[2] || 'reports/lighthouse');
if (!fs.existsSync(dir)) {
  console.log(`No Lighthouse reports in ${dir}`);
  process.exit(0);
}

const byUrl = new Map();
for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.json'))) {
  let lhr;
  try {
    lhr = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'));
  } catch {
    continue;
  }
  if (!lhr.categories || !lhr.requestedUrl) continue;
  // Keep one report per URL (the reports for repeated runs are near identical).
  if (!byUrl.has(lhr.requestedUrl)) byUrl.set(lhr.requestedUrl, lhr);
}

const lines = ['## Lighthouse CI scores', ''];
lines.push('| URL | Performance | Accessibility | Best practices | SEO |');
lines.push('| :--- | :---: | :---: | :---: | :---: |');
const score = (lhr, id) =>
  lhr.categories[id] ? Math.round(lhr.categories[id].score * 100) : 'n/a';
for (const [url, lhr] of byUrl) {
  lines.push(
    `| ${url} | ${score(lhr, 'performance')} | ${score(lhr, 'accessibility')} | ${score(lhr, 'best-practices')} | ${score(lhr, 'seo')} |`
  );
}
for (const [url, lhr] of byUrl) {
  const failing = [];
  for (const [catId, cat] of Object.entries(lhr.categories)) {
    for (const ref of cat.auditRefs) {
      const audit = lhr.audits[ref.id];
      if (ref.weight > 0 && audit && audit.score !== null && audit.score < 1) {
        const nodes = (audit.details?.items || [])
          .slice(0, 3)
          .map((i) => i.node?.selector || i.url || '')
          .filter(Boolean)
          .join(', ');
        failing.push(
          `- **${catId}** \`${ref.id}\` (score ${audit.score}): ${audit.title}${nodes ? ` — ${nodes}` : ''}`
        );
      }
    }
  }
  if (failing.length) lines.push('', `### Audits losing points on ${url}`, '', ...failing);
}

const text = lines.join('\n') + '\n';
console.log(text);
if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, text);
