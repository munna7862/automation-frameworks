#!/usr/bin/env node
/**
 * Keeps the official Playwright Docker image in step with the installed @playwright/test
 * (Sprint 12.3). The image ships its own browsers and system libraries for one Playwright
 * release; running a newer package on an older image is what this check stops.
 *
 * Usage: node scripts/check-playwright-image.js   (exit 1 on any mismatch)
 */
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const FILES = ['.github/workflows/_reusable-e2e.yml', 'infra/images/test-runner/Dockerfile'];
const IMAGE = /mcr\.microsoft\.com\/playwright:v(\d+\.\d+\.\d+)/g;

function installedVersion() {
  const pkg = require.resolve('@playwright/test/package.json', {
    paths: [path.join(root, 'playwright-e2e'), root]
  });
  return JSON.parse(fs.readFileSync(pkg, 'utf8')).version;
}

function imageVersions(file) {
  const text = fs.readFileSync(path.join(root, file), 'utf8');
  return [...text.matchAll(IMAGE)].map((m) => m[1]);
}

function main() {
  const want = installedVersion();
  let bad = 0;
  for (const file of FILES) {
    const found = imageVersions(file);
    if (found.length === 0) {
      console.error(`✗ ${file}: no mcr.microsoft.com/playwright image found`);
      bad++;
      continue;
    }
    for (const v of found) {
      if (v !== want) {
        console.error(`✗ ${file}: image v${v}, but @playwright/test is ${want}`);
        bad++;
      } else {
        console.log(`✓ ${file}: v${v}`);
      }
    }
  }
  if (bad) {
    console.error(`Update the image tag to v${want} (keep the -jammy suffix) in the files above.`);
  }
  return bad ? 1 : 0;
}

if (require.main === module) process.exit(main());
module.exports = { imageVersions, installedVersion };
