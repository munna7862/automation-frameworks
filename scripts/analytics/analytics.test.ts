import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'fs';
import path from 'path';
import { classify, allureCategories } from './classify';
import { catalogId, errorSignature } from './signature';
import {
  fromAllure,
  fromK6,
  fromPlaywright,
  normalize,
  readAllureDir,
  RunMeta
} from './normalize-results';

const fixture = (name: string) => path.join(__dirname, 'fixtures', name);
const meta: RunMeta = {
  runId: '1',
  runAttempt: 1,
  workflow: 'nightly-regression',
  project: 'default',
  targetEnv: 'DOCKER',
  commit: 'abc1234',
  branch: 'main',
  event: 'schedule'
};

test('classify: environment, test defect, product defect, intentional bug', () => {
  assert.equal(classify({ error: 'Error: connect ECONNREFUSED 127.0.0.1:4000' }), 'environment');
  assert.equal(classify({ error: 'page.goto: net::ERR_CONNECTION_RESET' }), 'environment');
  assert.equal(classify({ error: 'Request failed with status 503' }), 'environment');
  assert.equal(classify({ error: 'locator.click: Timeout 15000ms exceeded.' }), 'test-defect');
  assert.equal(classify({ error: 'strict mode violation: resolved to 2 elements' }), 'test-defect');
  assert.equal(
    classify({ error: 'Target page, context or browser has been closed' }),
    'test-defect'
  );
  assert.equal(classify({ error: 'expect(received).toBe(expected)' }), 'product-defect');
  assert.equal(classify({ error: 'something odd' }), 'product-defect');
  assert.equal(classify({ error: 'ECONNREFUSED', intentionalBug: true }), 'intentional-bug');
  assert.equal(classify({ error: '' }), undefined);
});

test('allure categories cover every rule and compile as regular expressions', () => {
  const cats = allureCategories();
  assert.deepEqual(
    cats.map((c) => c.name),
    ['Known intentional bug', 'Environment', 'Test defect', 'Product defect']
  );
  for (const c of cats) {
    // Allure runs these in Java; strip the leading inline flags for JS.
    assert.doesNotThrow(() => new RegExp(String(c.messageRegex).replace(/^\(\?[si]+\)/, '')));
  }
});

test('allure categories agree with classify(), first match wins as in Allure', () => {
  const cats = allureCategories();
  const allureCategory = (message: string): string | undefined =>
    cats.find((c) => {
      const src = String(c.messageRegex);
      const flags = /^\(\?([si]+)\)/.exec(src)?.[1] ?? '';
      return new RegExp(`^(?:${src.replace(/^\(\?[si]+\)/, '')})$`, flags).test(message);
    })?.name as string | undefined;
  const names: Record<string, string> = {
    environment: 'Environment',
    'test-defect': 'Test defect',
    'product-defect': 'Product defect'
  };
  // Synthetic messages in each framework's own words.
  for (const message of [
    'Error: connect ECONNREFUSED 127.0.0.1:4000',
    'Error: Request failed: econnreset',
    'TimeoutError: locator.click: Timeout 5000ms exceeded.',
    'NoSuchElementError: no such element: Unable to locate element',
    'Error: element ("[data-testid=x]") still not displayed after 10000ms',
    'Error: expect(locator).toHaveText(expected) failed\n\nExpected: "3"\nReceived: "2"',
    'Expect $(`[data-testid="cart-count"]`) to have text\n\nExpected: "3"\nReceived: "2"',
    "AssertionError: expected 'a' to equal 'b'",
    'something odd happened'
  ]) {
    assert.equal(allureCategory(message), names[classify({ error: message })!], message);
  }
});

test('errorSignature strips volatile parts and is stable', () => {
  const a = errorSignature(
    'TimeoutError: waiting for http://localhost:5173/books/12 at 2026-12-15T01:02:03Z id 3f2a9c1e-1111-2222-3333-444455556666'
  );
  const b = errorSignature(
    'TimeoutError: waiting for http://localhost:5173/books/99 at 2026-12-16T09:08:07Z id 9b1d0000-aaaa-bbbb-cccc-ddddeeeeffff'
  );
  assert.ok(a);
  assert.equal(a, b);
  assert.match(a!, /^TimeoutError: waiting for <url> at <time> id <uuid>#[0-9a-f]{6}$/);
  assert.equal(errorSignature('\n\n  '), undefined);
  assert.equal(errorSignature(undefined), undefined);
});

test('catalogId uses the title prefix, else file::title', () => {
  assert.equal(catalogId('API_ORD_01: Create order', 'x'), 'API_ORD_01');
  assert.equal(catalogId('UI-KBD-01: Keyboard journey @a11y', 'x'), 'UI-KBD-01');
  assert.equal(catalogId('Totals add up', 'ui/a.spec.ts'), 'ui/a.spec.ts::Totals add up');
});

test('playwright adapter: statuses, retries, flaky counted once, categories', () => {
  const report = JSON.parse(readFileSync(fixture('playwright-results.json'), 'utf8'));
  const run = fromPlaywright(report, meta);
  assert.equal(run.schemaVersion, 1);
  assert.equal(run.framework, 'playwright');
  assert.equal(run.startedAt, '2026-12-15T01:30:00.000Z');
  assert.equal(run.tests.length, 6);
  const byId = Object.fromEntries(run.tests.map((t) => [t.id, t]));

  assert.equal(byId['UI-CHK-001'].status, 'passed');
  assert.equal(byId['UI-CHK-001'].category, undefined);

  const flaky = byId['UI-CHK-002'];
  assert.equal(flaky.status, 'flaky');
  assert.equal(flaky.retries, 1);
  assert.equal(flaky.durationMs, 20000);
  assert.equal(flaky.category, 'test-defect');
  assert.match(flaky.errorSignature!, /^TimeoutError: locator\.click: Timeout <n>ms exceeded\.#/);

  const failed = byId['ui/Checkout/Test_001.spec.ts::Totals add up'];
  assert.equal(failed.status, 'failed');
  assert.equal(failed.retries, 1);
  assert.equal(failed.category, 'product-defect');

  assert.equal(byId['API_ORD_09'].category, 'environment');
  assert.equal(byId['BUG_07'].category, 'intentional-bug');
  assert.equal(byId['ui/Checkout/Test_001.spec.ts::Skipped on CI'].status, 'skipped');
});

test('playwright adapter can keep one project only', () => {
  const report = JSON.parse(readFileSync(fixture('playwright-results.json'), 'utf8'));
  const run = fromPlaywright(report, { ...meta, project: 'api' }, 'api');
  assert.deepEqual(
    run.tests.map((t) => t.id),
    ['API_ORD_09']
  );
});

test('allure adapter: groups retries by historyId and ignores other files', () => {
  const run = fromAllure(readAllureDir(fixture('allure-sample')), 'selenium', meta);
  assert.equal(run.tests.length, 3);
  const byId = Object.fromEntries(run.tests.map((t) => [t.id, t]));
  assert.equal(byId['SEL-CAT-01'].status, 'passed');
  assert.equal(byId['SEL-CRT-02'].status, 'flaky');
  assert.equal(byId['SEL-CRT-02'].retries, 1);
  assert.equal(byId['SEL-CRT-02'].durationMs, 14000);
  assert.equal(byId['SEL-CRT-02'].category, 'test-defect');
  assert.equal(byId['SEL-CHK-03'].status, 'failed');
  assert.equal(byId['SEL-CHK-03'].category, 'product-defect');
  assert.equal(run.durationMs, 23000);
});

test('k6 adapter: one entry per threshold, both summary formats', () => {
  const run = fromK6(
    JSON.parse(readFileSync(fixture('k6-summary.json'), 'utf8')),
    meta,
    'smoke.js'
  );
  assert.equal(run.tests.length, 3);
  const status = Object.fromEntries(run.tests.map((t) => [t.title, t.status]));
  assert.equal(status['http_req_duration p(95)<500'], 'passed');
  assert.equal(status['http_req_duration p(99)<1500'], 'failed');
  assert.equal(status['http_req_failed rate<0.01'], 'passed');
  assert.equal(run.durationMs, 60000);
});

test('normalize: playwright reads its JSON file or, in the nightly, an Allure results folder', () => {
  const fromJson = normalize('playwright', fixture('playwright-results.json'), meta);
  assert.equal(fromJson.framework, 'playwright');
  assert.ok(fromJson.tests.length > 0);
  const fromFolder = normalize('playwright', fixture('allure-sample'), meta);
  assert.equal(fromFolder.framework, 'playwright');
  assert.deepEqual(
    fromFolder.tests.map((t) => t.status).sort(),
    fromAllure(readAllureDir(fixture('allure-sample')), 'selenium', meta)
      .tests.map((t) => t.status)
      .sort()
  );
});
