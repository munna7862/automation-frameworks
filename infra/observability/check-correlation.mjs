// Evaluate the actual provisioned panel against the catalog run, even after slow JMeter steps.
import assert from 'node:assert/strict';

const [testid, start, end] = process.argv.slice(2);
assert(testid && /^[a-zA-Z0-9_-]+$/.test(testid), 'Expected a simple k6 testid');
assert(
  Number.isInteger(+start) &&
    Number.isInteger(+end) &&
    +start > 0 &&
    +end > +start &&
    +end - +start <= 3600,
  'Invalid catalog window'
);

async function get(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(15000) });
  assert(response.ok, url + ' returned ' + response.status);
  return response.json();
}

const { dashboard } = await get('http://127.0.0.1:3000/api/dashboards/uid/bb-k6-load');
const panel = dashboard.panels.find((p) => p.title.includes('Catalog p95'));
async function samples(refId) {
  const target = panel.targets.find((t) => t.refId === refId);
  assert.equal(target.datasource.uid, 'obs-prometheus');
  const query = target.expr.replaceAll('$testid', testid).replaceAll('$scenario', '.*');
  if (refId === 'A') assert(query.includes('name="GET /api/books"') && query.includes(testid));
  if (refId === 'D') assert(query.includes('method="GET"') && query.includes('route="/api/books"'));
  const params = new URLSearchParams({ query, start, end, step: '5' });
  const result = await get('http://127.0.0.1:9090/api/v1/query_range?' + params);
  assert.equal(result.status, 'success');
  assert.equal(result.data.result.length, 1, target.legendFormat);
  return new Map(result.data.result[0].values.filter(([, v]) => Number.isFinite(+v) && +v > 0));
}

const [client, server, heap] = await Promise.all(['A', 'D', 'B'].map(samples));
const overlap = [...client.keys()].filter((t) => server.has(t) && heap.has(t));
assert(overlap.length >= 2, 'Need two concurrent positive catalog p95 and heap samples');
console.table(
  overlap.map((t) => ({
    timestamp: t,
    clientMs: client.get(t),
    serverMs: server.get(t),
    heapMiB: heap.get(t)
  }))
);
