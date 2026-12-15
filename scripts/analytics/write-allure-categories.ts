#!/usr/bin/env tsx
/**
 * Writes scripts/analytics/allure-categories.json from the shared rules in classify.ts
 * (Sprint 12.1, US-AF-1213). Run after changing a rule:
 *
 *   npx tsx scripts/analytics/write-allure-categories.ts
 *
 * `--check` fails when the committed file is out of date (used by `npm run test:analytics`).
 * scripts/generate-allure-environment.js copies it into each `allure-results/categories.json`,
 * so every Allure report groups failures the same way the analytics do.
 */
import { readFileSync, writeFileSync } from 'fs';
import path from 'path';
import { allureCategories } from './classify';

export const CATEGORY_FILE = path.resolve(__dirname, 'allure-categories.json');

function readCurrent(): string | undefined {
  try {
    return JSON.stringify(JSON.parse(readFileSync(CATEGORY_FILE, 'utf8')));
  } catch {
    return undefined;
  }
}

function main(): void {
  const expected = allureCategories();
  if (process.argv.includes('--check')) {
    // Compare parsed JSON, so Prettier's layout of the committed file doesn't matter.
    if (readCurrent() !== JSON.stringify(expected)) {
      console.error(
        `Out of date: ${CATEGORY_FILE}. Run scripts/analytics/write-allure-categories.ts`
      );
      process.exit(1);
    }
    console.log('allure-categories.json is up to date');
    return;
  }
  writeFileSync(CATEGORY_FILE, `${JSON.stringify(expected, null, 2)}\n`);
  console.log(`Wrote ${CATEGORY_FILE}`);
}

if (require.main === module) main();
