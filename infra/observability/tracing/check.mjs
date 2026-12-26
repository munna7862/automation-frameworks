// One disposable k6 request. Never read the normal performance target or follow redirects.
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';

const traceId = randomBytes(16).toString('hex');
const parentId = randomBytes(8).toString('hex');
const jaeger = 'http://127.0.0.1:16686';

async function waitFor(url) {
  for (let attempt = 0; attempt < 40; attempt++) {
    const response = await fetch(url, {
      redirect: 'error',
      signal: AbortSignal.timeout(1500)
    }).catch(() => null);
    if (response?.ok) return response.json();
    await response?.body?.cancel();
    await delay(500);
  }
  throw new Error('No successful response from ' + url);
}

await Promise.all([
  waitFor('http://127.0.0.1:14000/api/health'),
  waitFor(jaeger + '/api/v3/services')
]);
execFileSync(
  'k6',
  ['run', '--no-usage-report', fileURLToPath(new URL('./catalog.js', import.meta.url))],
  {
    timeout: 30000,
    stdio: 'inherit',
    env: { PATH: process.env.PATH, TRACE_ID: traceId, PARENT_ID: parentId }
  }
);

const result = await waitFor(jaeger + '/api/traces/' + traceId);
assert(!JSON.stringify(result).includes('synthetic-marker'), 'Request data reached Jaeger');
assert.equal(result.data.length, 1);
const [trace] = result.data;
assert.equal(trace.traceID, traceId);
assert.equal(trace.spans.length, 1);
const [span] = trace.spans;
assert.equal(span.traceID, traceId);
assert.equal(span.operationName, 'GET /api/books');
assert.deepEqual(span.references, [{ refType: 'CHILD_OF', traceID: traceId, spanID: parentId }]);
assert.deepEqual(span.logs, []);
assert.deepEqual(trace.processes[span.processID], { serviceName: 'buggybooks-catalog', tags: [] });
assert.deepEqual(Object.fromEntries(span.tags.map(({ key, value }) => [key, value])), {
  'otel.scope.name': 'buggybooks',
  'http.request.method': 'GET',
  'http.route': '/api/books',
  'http.status_code': 200,
  'span.kind': 'server'
});
console.log(`GET /api/books · ${span.duration / 1000} ms · ${jaeger}/trace/${traceId}`);
