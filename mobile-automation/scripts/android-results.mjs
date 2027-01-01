import assert from 'node:assert/strict';
import { mkdirSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const expected = ['AND_BASE_01', 'AND_BASE_02', 'AND_BASE_03'];
const resultsDir = new URL('../allure-results/android-baseline/', import.meta.url);

export function assertBaselineResults(results) {
  assert.equal(results.length, expected.length, 'Require exactly three Android test results');
  const ids = results.map(({ name, status }) => {
    assert.equal(status, 'passed', `Android test did not pass: ${name}`);
    const id = /^AND_BASE_\d{2}:/.exec(name)?.[0].slice(0, -1);
    assert(id, `Unexpected Android test name: ${name}`);
    return id;
  });
  assert.deepEqual(ids.sort(), expected, 'Android baseline test IDs missing or repeated');
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const operation = process.argv[2];
  if (operation === 'reset') {
    // This directory holds only the generated results of this baseline, not legacy runs.
    rmSync(resultsDir, { recursive: true, force: true });
    mkdirSync(resultsDir, { recursive: true });
  } else if (operation === 'check') {
    const results = readdirSync(resultsDir)
      .filter((name) => name.endsWith('-result.json'))
      .map((name) => JSON.parse(readFileSync(new URL(name, resultsDir), 'utf8')));
    assertBaselineResults(results);
    console.log(
      'Verified 3 distinct Android baseline tests passed, no skipped or duplicate results.'
    );
  } else {
    throw new Error('Usage: android-results.mjs reset|check');
  }
}
