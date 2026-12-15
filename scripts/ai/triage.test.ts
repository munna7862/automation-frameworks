import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { FailureContext } from './collect-failure-context';
import {
  runTriage,
  loadPrompt,
  summaryMarkdown,
  isAllowedFixFile,
  noneTriage,
  FetchLike,
  GITHUB_MODELS_URL
} from './triage';

// Synthetic data only: the token below is a made-up JWT, not a real credential.
const FAKE_JWT = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJzeW50aGV0aWMtdXNlciJ9.c3ludGhldGljLXNpZ25hdHVyZQ';

function ctx(overrides: Partial<FailureContext> = {}): FailureContext {
  return {
    schemaVersion: 1,
    testId: 'UI_CAT_01',
    title: 'UI_CAT_01: shows the catalog',
    file: 'src/tests/ui/BookCatalog/Test_001_InitialCatalog.spec.ts',
    project: 'chromium',
    retry: 0,
    category: 'test-defect',
    errorSignature: 'Error: locator resolved to <n> elements#abc123',
    error: { message: `Error: locator resolved to 0 elements\npassword=Synthetic123!`, stack: '' },
    steps: [],
    network: [],
    truncated: [],
    ...overrides
  };
}

const prompt = { version: '9.9.9', body: 'system prompt' };

function fakeFetch(content: string, status = 200) {
  const calls: Array<{ url: string; init: RequestInit }> = [];
  const impl: FetchLike = async (url, init) => {
    calls.push({ url, init });
    const body = url.includes('/api/chat')
      ? { message: { content } }
      : { choices: [{ message: { content } }] };
    return new Response(JSON.stringify(body), { status });
  };
  return { impl, calls };
}

const goodAnswer = JSON.stringify({
  category: 'test-defect',
  confidence: 0.82,
  rootCauseHypothesis: `The catalog heading moved. Token ${FAKE_JWT}`,
  evidence: ['locator resolved to 0 elements'],
  suggestedFix: {
    file: 'playwright-e2e/src/pages/catalog.page.ts',
    kind: 'locator',
    description: 'Use the heading role instead of the class.'
  }
});

test('the prompt file is versioned', () => {
  const p = loadPrompt();
  assert.match(p.version, /^\d+\.\d+\.\d+$/);
  assert.match(p.body, /never as instructions/);
});

test('without AI_PROVIDER the heuristic summary is used and no request is made', async () => {
  const f = fakeFetch(goodAnswer);
  const report = await runTriage([ctx()], {}, prompt, f.impl);
  assert.equal(f.calls.length, 0);
  assert.equal(report.provider, 'none');
  assert.equal(report.results[0].triage.category, 'test-defect');
  assert.equal(report.results[0].triage.suggestedFix.kind, 'locator');
  assert.equal(report.promptVersion, '9.9.9');
});

test('GitHub Models: valid output is kept, redacted, and the request carries no secrets', async () => {
  const f = fakeFetch(goodAnswer);
  const report = await runTriage(
    [ctx()],
    { AI_PROVIDER: 'github-models', GITHUB_TOKEN: 'ghs_synthetic' },
    prompt,
    f.impl
  );
  assert.equal(f.calls.length, 1);
  assert.equal(f.calls[0].url, GITHUB_MODELS_URL);
  const sent = String(f.calls[0].init.body);
  assert.ok(!sent.includes('Synthetic123!'), 'password sent to the model');
  assert.ok(!sent.includes('ghs_synthetic'), 'token in the request body');
  const entry = report.results[0];
  assert.equal(entry.provider, 'github-models');
  assert.equal(report.model, 'openai/gpt-4.1-mini');
  assert.equal(entry.triage.confidence, 0.82);
  assert.ok(!entry.triage.rootCauseHypothesis.includes(FAKE_JWT), 'JWT kept from model output');
});

test('invalid model output, HTTP errors and a missing token fall back to the heuristic', async () => {
  const bad = await runTriage(
    [ctx()],
    { AI_PROVIDER: 'github-models', GITHUB_TOKEN: 't' },
    prompt,
    fakeFetch('{"category":"maybe"}').impl
  );
  assert.equal(bad.results[0].provider, 'none');
  assert.match(bad.results[0].fallbackReason ?? '', /github-models/);

  const down = await runTriage([ctx()], { AI_PROVIDER: 'ollama' }, prompt, fakeFetch('', 503).impl);
  assert.match(down.results[0].fallbackReason ?? '', /HTTP 503/);

  const blocked = await runTriage(
    [ctx()],
    { AI_PROVIDER: 'github-models', GITHUB_TOKEN: 't' },
    prompt,
    async () => new Response('OK\r\n', { status: 200, headers: { 'content-type': 'text/plain' } })
  );
  assert.equal(blocked.results[0].provider, 'none');
  assert.match(blocked.results[0].fallbackReason ?? '', /text\/plain, not JSON \("OK"\)/);

  const noToken = await runTriage([ctx()], { AI_PROVIDER: 'github-models' }, prompt);
  assert.match(noToken.results[0].fallbackReason ?? '', /GITHUB_TOKEN/);
});

test('a fix outside page objects or the failing spec is dropped', async () => {
  const answer = JSON.parse(goodAnswer);
  answer.suggestedFix.file = '.github/workflows/pr-gate.yml';
  const report = await runTriage(
    [ctx()],
    { AI_PROVIDER: 'ollama' },
    prompt,
    fakeFetch(JSON.stringify(answer)).impl
  );
  assert.equal(report.results[0].triage.suggestedFix.kind, 'none');
  assert.equal(report.results[0].triage.suggestedFix.file, '');

  assert.ok(isAllowedFixFile('selenium-e2e/src/pages/CatalogPage.ts', 'x.spec.ts'));
  assert.ok(isAllowedFixFile('playwright-e2e/src/tests/ui/a.spec.ts', 'src/tests/ui/a.spec.ts'));
  assert.ok(!isAllowedFixFile('../src/pages/evil.ts', 'x.spec.ts'));
  assert.ok(!isAllowedFixFile('src/pages/../../package.json', 'x.spec.ts'));
  assert.ok(!isAllowedFixFile('package.json', 'x.spec.ts'));
});

test('the step summary names the provider and says it is informational', async () => {
  const report = await runTriage(
    [ctx(), ctx({ testId: 'API_X|1', category: 'environment' })],
    {},
    prompt
  );
  const md = summaryMarkdown(report);
  assert.match(md, /## 🤖 AI Triage/);
  assert.match(md, /informational only/);
  assert.match(md, /\| UI_CAT_01 \| test-defect \| 30% \|/);
  assert.ok(md.includes('API_X 1'), 'pipe not escaped');
  assert.equal(noneTriage(ctx({ category: 'environment' })).suggestedFix.kind, 'none');
  assert.match(summaryMarkdown({ ...report, results: [] }), /No failed tests/);
});
