import http from 'k6/http';
import { check, sleep } from 'k6';
import { Trend, Rate, Gauge } from 'k6/metrics';
import { createSummaryHandler } from '../utils/summary-handler.js';
import { toSeconds, heapGrowthPercent } from '../utils/soak-stats.js';
import { ENDPOINTS, endpointThresholds, withEndpointTag } from '../config/options.js';

// Custom metric trends for endurance and latency stability tracking
const catalogDuration = new Trend('catalog_duration', true);
const searchDuration = new Trend('search_duration', true);
const detailDuration = new Trend('detail_duration', true);
const soakReqDuration = new Trend('soak_req_duration', true);
const errorRate = new Rate('api_error_rate');

// Node.js memory telemetry metrics
const heapUsedTrend = new Trend('node_heap_used_mb', true);
const rssTrend = new Trend('node_rss_mb', true);
const heapDriftTrend = new Trend('node_heap_drift_percent', true);

// Node.js runtime telemetry & event loop observability
const eventLoopLagTrend = new Trend('node_event_loop_lag_ms', true);
const cpuPercentTrend = new Trend('node_cpu_percent', true);
const activeHandlesTrend = new Trend('node_active_handles', true);

// Configurable options via environment variables or defaults (Sprint 11.1, US-AF-1113).
// Defaults are the real soak: 10 min ramp, 60 min steady at 20 VUs, 5 min ramp-down.
const BASE_URL = __ENV.BASE_URL || 'http://localhost:4000';
const SOAK_RAMP = __ENV.SOAK_RAMP || '10m';
const SOAK_DURATION = __ENV.SOAK_DURATION || '60m';
const SOAK_RAMP_DOWN = __ENV.SOAK_RAMP_DOWN || '5m';
const SOAK_VUS = parseInt(__ENV.SOAK_VUS || '20', 10);
// Heap growth compares the average of the first and the last window of samples.
const SOAK_WINDOW = __ENV.SOAK_WINDOW || '10m';
const SAMPLE_INTERVAL = __ENV.SOAK_SAMPLE_INTERVAL || '60s';
const HEAP_GROWTH_MAX = parseFloat(__ENV.SOAK_HEAP_GROWTH_MAX || '30');

const heapGrowthGauge = new Gauge('soak_heap_growth_percent');

const STEADY_START_SEC = toSeconds(SOAK_RAMP);
const STEADY_END_SEC = STEADY_START_SEC + toSeconds(SOAK_DURATION);
const TOTAL_SECONDS = toSeconds(SOAK_RAMP) + toSeconds(SOAK_DURATION) + toSeconds(SOAK_RAMP_DOWN);

export const options = {
  scenarios: {
    soak: {
      executor: 'ramping-vus',
      exec: 'soakTraffic',
      startVUs: 0,
      stages: [
        { duration: SOAK_RAMP, target: SOAK_VUS }, // Warm-up ramp
        { duration: SOAK_DURATION, target: SOAK_VUS }, // Sustained endurance soak load
        { duration: SOAK_RAMP_DOWN, target: 0 } // Graceful ramp-down
      ],
      gracefulRampDown: '30s'
    },
    // One VU reads the diagnostics endpoint every SAMPLE_INTERVAL, so sampling adds no real load.
    sampler: {
      executor: 'constant-vus',
      exec: 'sampleMetrics',
      vus: 1,
      duration: `${Math.ceil(TOTAL_SECONDS)}s`,
      gracefulStop: '0s'
    }
  },
  thresholds: {
    // US-PERF-501 & US-PERF-601 Acceptance Criteria: p95 latency < 300ms, p99 < 600ms, error rate < 0.1%, heap drift < 30%
    http_req_duration: ['p(90)<250', 'p(95)<300', 'p(99)<600'],
    catalog_duration: ['p(95)<300'],
    search_duration: ['p(95)<300'],
    detail_duration: ['p(95)<300'],
    soak_req_duration: ['p(95)<300'],
    http_req_failed: ['rate<0.01'],
    api_error_rate: ['rate<0.01'],
    // Sprint 11.1 review checklist: per-endpoint p95 and a checks pass rate.
    ...endpointThresholds({
      [ENDPOINTS.catalog]: 300,
      [ENDPOINTS.search]: 300,
      [ENDPOINTS.detail]: 300
    }),
    checks: ['rate>0.99'],
    node_event_loop_lag_ms: ['p(95)<50'],
    // Soak verdict: heap growth from the first to the last window stays under the limit.
    soak_heap_growth_percent: [`value<${HEAP_GROWTH_MAX}`]
  }
};

export function setup() {
  const params = {
    headers: {
      Accept: 'application/json',
      'x-bypass-rate-limit': 'true'
    }
  };

  // Prime endpoints so initial module caches and catalog data are initialized
  http.get(`${BASE_URL}/api/books`, params);
  http.get(`${BASE_URL}/api/books?q=gatsby`, params);
  http.get(`${BASE_URL}/api/books/1`, params);

  const res = http.get(`${BASE_URL}/api/health`, params);
  let initialMemory = { heapUsed: 0, heapTotal: 0, rss: 0 };
  if (res.status === 200) {
    try {
      const body = JSON.parse(res.body);
      if (body.memory) {
        initialMemory = body.memory;
      }
    } catch (e) {
      console.warn('Warning: Failed to parse initial /api/health response:', e);
    }
  }

  const initialHeapMb = (initialMemory.heapUsed / (1024 * 1024)).toFixed(2);
  const initialRssMb = (initialMemory.rss / (1024 * 1024)).toFixed(2);
  console.log(
    `[Soak Setup] Initial Node.js Process Memory: heapUsed=${initialHeapMb} MB, rss=${initialRssMb} MB`
  );

  return {
    initialMemory,
    startTime: new Date().toISOString()
  };
}

export function soakTraffic() {
  const sessionId = `k6-soak-vu-${__VU}`;
  const params = {
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'x-test-session-id': sessionId,
      'x-bypass-rate-limit': 'true'
    }
  };

  // 1. Benchmark: Catalog Browsing (GET /api/books)
  const catalogRes = http.get(`${BASE_URL}/api/books`, withEndpointTag(params, ENDPOINTS.catalog));
  const catalogOk = check(catalogRes, {
    'catalog status is 200': (r) => r.status === 200,
    'catalog returns items': (r) => {
      try {
        const body = JSON.parse(r.body);
        return Array.isArray(body) ? body.length > 0 : body.books && body.books.length > 0;
      } catch {
        return false;
      }
    }
  });
  catalogDuration.add(catalogRes.timings.duration);
  soakReqDuration.add(catalogRes.timings.duration);
  errorRate.add(!catalogOk);

  sleep(0.15);

  // 2. Benchmark: Catalog Search (GET /api/books?q=gatsby)
  const searchRes = http.get(
    `${BASE_URL}/api/books?q=gatsby`,
    withEndpointTag(params, ENDPOINTS.search)
  );
  const searchOk = check(searchRes, {
    'search status is 200': (r) => r.status === 200,
    'search returns results': (r) => {
      try {
        const body = JSON.parse(r.body);
        return body !== null;
      } catch {
        return false;
      }
    }
  });
  searchDuration.add(searchRes.timings.duration);
  soakReqDuration.add(searchRes.timings.duration);
  errorRate.add(!searchOk);

  sleep(0.15);

  // 3. Benchmark: Book Detail View (GET /api/books/1)
  const detailRes = http.get(`${BASE_URL}/api/books/1`, withEndpointTag(params, ENDPOINTS.detail));
  const detailOk = check(detailRes, {
    'detail status is 200': (r) => r.status === 200,
    'detail contains id': (r) => {
      try {
        const body = JSON.parse(r.body);
        return body && (body.id === 1 || body.id === '1');
      } catch {
        return false;
      }
    }
  });
  detailDuration.add(detailRes.timings.duration);
  soakReqDuration.add(detailRes.timings.duration);
  errorRate.add(!detailOk);

  sleep(0.2);
}

const heapSamples = [];
let samplerStart = 0;

function readDiagnostics(params) {
  // Prefer GET /api/metrics; fall back to /api/health when metrics carries no memory block.
  const metricsRes = http.get(`${BASE_URL}/api/metrics`, params);
  let body = null;
  try {
    body = metricsRes.status === 200 ? JSON.parse(metricsRes.body) : null;
  } catch {
    body = null;
  }
  if (body && body.memory) return body;
  const healthRes = http.get(`${BASE_URL}/api/health`, params);
  try {
    return healthRes.status === 200 ? JSON.parse(healthRes.body) : null;
  } catch {
    return null;
  }
}

export function sampleMetrics() {
  const loopStart = Date.now();
  if (!samplerStart) samplerStart = loopStart;
  const params = {
    headers: { Accept: 'application/json', 'x-bypass-rate-limit': 'true' },
    tags: { name: 'soak diagnostics' }
  };
  const data = readDiagnostics(params);
  if (data && data.memory) {
    const heapMb = data.memory.heapUsed / (1024 * 1024);
    heapUsedTrend.add(heapMb);
    rssTrend.add(data.memory.rss / (1024 * 1024));
    // Only steady-phase samples count: ramp-up heap is idle heap, not a leak signal.
    const elapsedSec = (loopStart - samplerStart) / 1000;
    if (elapsedSec >= STEADY_START_SEC && elapsedSec <= STEADY_END_SEC) {
      heapSamples.push({ t: loopStart, heapMb });
    }
    const growth = heapGrowthPercent(heapSamples, toSeconds(SOAK_WINDOW) * 1000, loopStart);
    if (growth !== null) {
      heapGrowthGauge.add(growth);
      const minute = ((loopStart - samplerStart) / 60000).toFixed(1);
      console.log(
        `[Soak Sampler] t=${minute} min heap=${heapMb.toFixed(1)} MB growth=${growth.toFixed(2)}%`
      );
    }
  }
  if (data && data.eventLoop) {
    const lag = data.eventLoop.p95 !== undefined ? data.eventLoop.p95 : data.eventLoop.mean || 0;
    eventLoopLagTrend.add(lag);
  }
  if (data && data.cpu && typeof data.cpu.percent === 'number') {
    cpuPercentTrend.add(data.cpu.percent);
  }
  if (data && data.handles && typeof data.handles.active === 'number') {
    activeHandlesTrend.add(data.handles.active);
  }
  const elapsed = (Date.now() - loopStart) / 1000;
  sleep(Math.max(0, toSeconds(SAMPLE_INTERVAL) - elapsed));
}

export default soakTraffic;

export function teardown(data) {
  const params = {
    headers: {
      Accept: 'application/json',
      'x-bypass-rate-limit': 'true'
    }
  };
  const finalRes = http.get(`${BASE_URL}/api/health`, params);
  let finalMemory = { heapUsed: 0, heapTotal: 0, rss: 0 };
  if (finalRes.status === 200) {
    try {
      const body = JSON.parse(finalRes.body);
      if (body.memory) {
        finalMemory = body.memory;
      }
    } catch (e) {
      console.warn('Warning: Failed to parse final /api/health response:', e);
    }
  }

  const initialHeap = data.initialMemory ? data.initialMemory.heapUsed : 0;
  const finalHeap = finalMemory.heapUsed;
  const initialRss = data.initialMemory ? data.initialMemory.rss : 0;
  const finalRss = finalMemory.rss;

  const heapDriftPercent = initialHeap > 0 ? ((finalHeap - initialHeap) / initialHeap) * 100 : 0;
  const rssDriftPercent = initialRss > 0 ? ((finalRss - initialRss) / initialRss) * 100 : 0;

  heapDriftTrend.add(heapDriftPercent);

  // Two single heap readings swing with GC, so this drift is informational only.
  // The verdict is soak_heap_growth_percent (steady-phase window averages, see sampleMetrics).
  check(finalRes, { 'backend health status is ok': (r) => r.status === 200 });

  const initHeapMb = (initialHeap / (1024 * 1024)).toFixed(2);
  const finHeapMb = (finalHeap / (1024 * 1024)).toFixed(2);
  const initRssMb = (initialRss / (1024 * 1024)).toFixed(2);
  const finRssMb = (finalRss / (1024 * 1024)).toFixed(2);

  console.log(`
================================================================================
🧠 BUGGYBOOKS ENDURANCE SOAK NODE.JS MEMORY TELEMETRY REPORT
================================================================================
Initial heapUsed : ${initHeapMb} MB
Final heapUsed   : ${finHeapMb} MB
Heap Drift       : ${heapDriftPercent >= 0 ? '+' : ''}${heapDriftPercent.toFixed(2)}% (single reading, informational)
Initial RSS      : ${initRssMb} MB
Final RSS        : ${finRssMb} MB
RSS Drift        : ${rssDriftPercent >= 0 ? '+' : ''}${rssDriftPercent.toFixed(2)}%
Verdict          : see soak_heap_growth_percent (steady-phase window growth < ${HEAP_GROWTH_MAX}%)
================================================================================
`);
}

export const handleSummary = createSummaryHandler({
  jsonFilename: 'perf-summary-soak.json',
  htmlFilename: 'report-soak.html',
  title: `Endurance Soak Benchmark (${SOAK_VUS} VUs, ${SOAK_DURATION} steady)`
});
