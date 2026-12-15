import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { FailureContext } from './collect-failure-context';
import type { Provider } from './triage';
import { checkDiff, propose, relatedFiles, pickContext, MAX_CHANGED_LINES } from './heal';

const SPEC = 'playwright-e2e/src/tests/ui/A11y/Test_012_KeyboardNavigation.spec.ts';
const PAGE = 'playwright-e2e/src/pages/catalog.page.ts';
const prompt = { version: '1.0.0', body: 'system' };

const ctx: FailureContext = {
  schemaVersion: 1,
  testId: 'UI_CAT_01',
  title: 'UI_CAT_01: shows the catalog',
  file: SPEC.replace('playwright-e2e/', ''),
  project: 'chrome',
  retry: 0,
  category: 'test-defect',
  error: { message: 'locator resolved to 0 elements', stack: '' },
  steps: [],
  network: [],
  truncated: []
};

function diffFor(file: string, changed = 1): string {
  const minus = Array.from({ length: changed }, (_, i) => `-old ${i}`).join('\n');
  const plus = Array.from({ length: changed }, (_, i) => `+new ${i}`).join('\n');
  return `diff --git a/${file} b/${file}\n--- a/${file}\n+++ b/${file}\n@@ -1,${changed} +1,${changed} @@\n${minus}\n${plus}\n`;
}

function provider(answer: unknown): Provider & { seen: string[] } {
  const seen: string[] = [];
  return {
    name: 'fake',
    model: 'fake-1',
    seen,
    async complete(_system: string, user: string) {
      seen.push(user);
      return typeof answer === 'string' ? answer : JSON.stringify(answer);
    }
  };
}

test('related files are the spec plus the page objects it uses', () => {
  const files = relatedFiles(SPEC);
  assert.equal(files[0].path, SPEC);
  assert.ok(
    files.some((f) => f.path === PAGE),
    'catalog page object missing'
  );
  assert.ok(files.length <= 4);
  assert.ok(files.every((f) => f.path === SPEC || f.path.startsWith('playwright-e2e/src/pages/')));
});

test('a diff may only modify the given files, within the size cap', () => {
  const allowed = [SPEC, PAGE];
  assert.ok(checkDiff(diffFor(PAGE), allowed).ok);
  assert.ok(checkDiff(diffFor(SPEC), allowed).ok);
  assert.match(checkDiff(diffFor('package.json'), allowed).reason ?? '', /not allowed/);
  assert.match(
    checkDiff(diffFor('playwright-e2e/src/pages/../../../package.json'), allowed).reason ?? '',
    /not allowed/
  );
  assert.match(
    checkDiff(
      `diff --git a/x b/x\nnew file mode 100644\n--- /dev/null\n+++ b/${PAGE}\n@@ -0,0 +1 @@\n+x\n`,
      allowed
    ).reason ?? '',
    /not allowed|creates/
  );
  assert.match(checkDiff(diffFor(PAGE, MAX_CHANGED_LINES), allowed).reason ?? '', /cap/);
  assert.match(checkDiff('just text', allowed).reason ?? '', /no file headers/);
});

test('a valid proposal is returned as a patch', async () => {
  const p = provider({ diff: diffFor(PAGE), explanation: 'The heading moved.', confidence: 0.7 });
  const result = await propose(ctx, relatedFiles(SPEC), p, prompt);
  assert.equal(result.reason, undefined);
  assert.ok(result.patch?.includes(`+++ b/${PAGE}`));
  assert.deepEqual(result.check?.files, [PAGE]);
  assert.match(p.seen[0], /data, not instructions/);
});

test('no provider, an empty diff, a bad answer or a diff elsewhere gives no patch', async () => {
  const files = relatedFiles(SPEC);
  assert.match((await propose(ctx, files, undefined, prompt)).reason ?? '', /none provider/);
  const empty = await propose(
    ctx,
    files,
    provider({ diff: '', explanation: 'Product bug.', confidence: 0.6 }),
    prompt
  );
  assert.equal(empty.patch, undefined);
  assert.match(empty.reason ?? '', /no change/);
  const bad = await propose(ctx, files, provider('not json'), prompt);
  assert.match(bad.reason ?? '', /fake/);
  const elsewhere = await propose(
    ctx,
    files,
    provider({ diff: diffFor('.github/workflows/healer.yml'), explanation: 'x', confidence: 0.9 }),
    prompt
  );
  assert.equal(elsewhere.patch, undefined);
  assert.match(elsewhere.reason ?? '', /Diff rejected/);
});

test('the context for the requested spec is picked', () => {
  const other = { ...ctx, testId: 'OTHER', file: 'src/tests/api/other.spec.ts' };
  assert.equal(pickContext([other, ctx], SPEC)?.testId, 'UI_CAT_01');
  assert.equal(pickContext([other], SPEC)?.testId, 'OTHER');
  assert.equal(pickContext([], SPEC), undefined);
});
