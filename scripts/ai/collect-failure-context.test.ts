import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import {
  collect,
  writeContexts,
  capContext,
  lastNetworkCalls,
  redactDeep,
  secretEnvValues,
  FailureContext,
  PwReport,
  MAX_CHARS
} from './collect-failure-context';

// Synthetic data only: the token below is a made-up JWT, not a real credential.
const FAKE_JWT = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJzeW50aGV0aWMtdXNlciJ9.c3ludGhldGljLXNpZ25hdHVyZQ';

function b64(text: string): string {
  return Buffer.from(text).toString('base64');
}

function makeFixture() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ai-ctx-'));
  const spec = path.join(dir, 'Example.spec.ts');
  fs.writeFileSync(
    spec,
    Array.from({ length: 60 }, (_, i) => `// line ${i + 1}`).join('\n'),
    'utf-8'
  );
  const network = JSON.stringify(
    Array.from({ length: 15 }, (_, i) => ({
      url: `http://localhost:4000/api/books/${i}`,
      method: i === 14 ? 'POST' : 'GET',
      durationMs: 12,
      headers: { authorization: `Bearer ${FAKE_JWT}`, cookie: 'sid=synthetic' },
      postData: i === 14 ? 'email=demo@example.com&password=Synthetic123!' : null,
      response: { status: i === 14 ? 500 : 200, body: 'x'.repeat(3000) }
    }))
  );
  const failing = (n: number) => ({
    title: `UI_CAT_0${n}: shows the catalog`,
    file: 'Example.spec.ts',
    tests: [
      {
        projectName: 'chromium',
        status: 'unexpected',
        expectedStatus: 'passed',
        results: [
          {
            status: 'failed',
            retry: 0,
            error: {
              message: `Error: expect(locator).toBeVisible() failed\nAuthorization: Bearer ${FAKE_JWT}`,
              stack: Array.from({ length: 50 }, (_, i) => `    at frame ${i}`).join('\n'),
              location: { file: spec, line: 30, column: 5 }
            },
            steps: [
              { title: 'Before Hooks' },
              { title: 'Navigate to catalog', steps: [{ title: 'page.goto' }] },
              { title: 'expect.toBeVisible', error: { message: 'failed' } }
            ],
            attachments: [
              { name: 'aria-snapshot', contentType: 'text/plain', body: b64('- heading "Books"') },
              { name: 'network-log', contentType: 'application/json', body: b64(network) },
              { name: 'screenshot', contentType: 'image/png', path: '/nowhere/shot.png' }
            ]
          }
        ]
      }
    ]
  });
  const report: PwReport = {
    config: { rootDir: dir },
    suites: [
      {
        title: 'Example.spec.ts',
        specs: [
          {
            title: 'UI_OK_01: passes',
            file: 'Example.spec.ts',
            tests: [
              {
                projectName: 'chromium',
                status: 'expected',
                expectedStatus: 'passed',
                results: [{ status: 'passed' }]
              }
            ]
          },
          {
            title: 'UI_FLAKY_01: passes on retry',
            file: 'Example.spec.ts',
            tests: [
              {
                projectName: 'chromium',
                status: 'flaky',
                expectedStatus: 'passed',
                results: [{ status: 'failed', error: { message: 'boom' } }, { status: 'passed' }]
              }
            ]
          },
          ...[1, 2, 3, 4, 5, 6, 7].map(failing)
        ]
      }
    ]
  } as unknown as PwReport;
  return { dir, report };
}

test('collects at most 5 failed tests and skips passing and flaky ones', () => {
  const { dir, report } = makeFixture();
  const contexts = collect(report, dir);
  assert.equal(contexts.length, 5);
  assert.deepEqual(
    contexts.map((c) => c.testId),
    ['UI_CAT_01', 'UI_CAT_02', 'UI_CAT_03', 'UI_CAT_04', 'UI_CAT_05']
  );
});

test('bundle holds the error, source, steps, signature, ARIA snapshot and last 10 calls', () => {
  const { dir, report } = makeFixture();
  const [ctx] = collect(report, dir);
  assert.ok(ctx.category, 'category from Sprint 12.1 classify()');
  assert.match(ctx.errorSignature ?? '', /toBeVisible/);
  assert.equal(ctx.error.stack.split('\n').length, 30);
  assert.equal(ctx.source?.failingLine, 30);
  assert.equal(ctx.source?.startLine, 10);
  assert.match(ctx.source?.excerpt ?? '', />\s+30 \| \/\/ line 30/);
  assert.ok(ctx.steps.includes('expect.toBeVisible ✗'));
  assert.ok(ctx.steps.includes('  page.goto'));
  assert.equal(ctx.ariaSnapshot, '- heading "Books"');
  assert.ok(ctx.network.length <= 10);
  assert.equal(ctx.network[ctx.network.length - 1].status, 500);
  assert.ok(JSON.stringify(ctx).length <= MAX_CHARS);
});

test('a planted JWT, password and cookie never reach the bundle', () => {
  const { dir, report } = makeFixture();
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'ai-out-'));
  const files = writeContexts(collect(report, dir), out);
  const text = files.map((f) => fs.readFileSync(f, 'utf-8')).join('\n');
  assert.ok(!text.includes(FAKE_JWT), 'JWT leaked');
  assert.ok(!text.includes('Synthetic123!'), 'password leaked');
  assert.ok(!text.includes('sid=synthetic'), 'cookie leaked');
  assert.ok(!text.toLowerCase().includes('authorization": '), 'headers kept');
  assert.ok(!text.includes('shot.png'), 'screenshot referenced');
  assert.equal(files.length, 5);
  assert.ok(files.every((f) => /UI_CAT_0\d-chromium\.json$/.test(f)));
});

test('network calls drop headers and cut bodies to 1 KB', () => {
  const calls = lastNetworkCalls(
    JSON.stringify([
      {
        url: 'u',
        method: 'GET',
        headers: { cookie: 'c' },
        response: { status: 200, body: 'y'.repeat(5000) }
      }
    ])
  );
  assert.equal(calls.length, 1);
  assert.ok(!('headers' in calls[0]));
  assert.ok((calls[0].responseBody ?? '').length < 1100);
  assert.deepEqual(lastNetworkCalls('not json'), []);
  assert.deepEqual(lastNetworkCalls(undefined), []);
});

test('an oversized bundle is cut under the cap and says what was cut', () => {
  const ctx: FailureContext = {
    schemaVersion: 1,
    testId: 'UI_BIG_01',
    title: 'big',
    file: 'Big.spec.ts',
    project: 'chromium',
    retry: 0,
    error: { message: 'm'.repeat(20_000), stack: 's'.repeat(20_000) },
    source: { file: 'f', startLine: 1, failingLine: 2, excerpt: 'e'.repeat(20_000) },
    steps: Array.from({ length: 40 }, (_, i) => `step ${i}`),
    ariaSnapshot: 'a'.repeat(20_000),
    network: Array.from({ length: 10 }, () => ({
      method: 'GET',
      url: 'u',
      responseBody: 'b'.repeat(1000)
    })),
    truncated: []
  };
  const capped = capContext(ctx);
  assert.ok(JSON.stringify(capped).length <= MAX_CHARS);
  assert.ok(capped.truncated.includes('network bodies'));
  assert.ok(capped.truncated.includes('ariaSnapshot'));
});

test('values of credential-like environment variables are masked everywhere', () => {
  const env = {
    E2E_PASSWORD: 'Synthetic-Pass-42',
    USER_NAME: 'demo.user',
    HOME: '/home/x',
    API_KEY: 'k'
  };
  const secrets = secretEnvValues(env);
  assert.deepEqual(secrets, ['Synthetic-Pass-42', 'demo.user']);
  const out = redactDeep(
    {
      steps: [
        'Fill "Synthetic-Pass-42" getByLabel(\'Password\')',
        'Fill "demo.user" getByLabel(\'User\')'
      ]
    },
    secrets
  );
  assert.ok(!JSON.stringify(out).includes('Synthetic-Pass-42'));
  assert.ok(!JSON.stringify(out).includes('demo.user'));
  assert.match(out.steps[0], /\[REDACTED_ENV\]/);
});
