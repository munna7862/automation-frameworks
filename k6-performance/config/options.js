/**
 * BuggyBooks k6 Virtual User Topologies & Global Configuration
 *
 * Defines staged VU ramp-up profiles, SLAs, and response time thresholds
 * for smoke, average load, stress, spike, and soak testing.
 */

const targetEnv = (__ENV.TARGET_ENV || __ENV.ENV || 'DOCKER').toUpperCase();
const ENV_URLS = {
  DOCKER: 'http://localhost:4000',
  STAGING: 'https://buggy-books.onrender.com',
  INTEROP: 'https://buggy-books.onrender.com'
};

// Target backend URL: defaults to DOCKER or targetEnv profile unless overridden by BASE_URL
export const BASE_URL = __ENV.BASE_URL || ENV_URLS[targetEnv] || 'http://localhost:4000';

/**
 * Reusable Virtual User Topologies
 */
export const topologies = {
  // Fast PR Smoke Gate (< 60s feedback, 5 VUs)
  smoke: {
    vus: parseInt(__ENV.VUS || '5', 10),
    duration: __ENV.DURATION || '10s',
    thresholds: {
      http_req_duration: ['p(95)<500', 'p(99)<1000'],
      catalog_duration: ['p(95)<500'],
      http_req_failed: ['rate<0.02']
    }
  },

  // Standard Average Load Benchmark (20 VUs)
  average: {
    stages: [
      { duration: '5s', target: 20 },
      { duration: '10s', target: 20 },
      { duration: '5s', target: 0 }
    ],
    thresholds: {
      http_req_duration: ['p(95)<800', 'p(99)<1500'],
      http_req_failed: ['rate<0.02']
    }
  },

  // Saturation & Concurrency Stress (50 VUs)
  stress: {
    stages: [
      { duration: '5s', target: 20 },
      { duration: '10s', target: 50 },
      { duration: '10s', target: 50 },
      { duration: '5s', target: 0 }
    ],
    thresholds: {
      http_req_duration: ['p(95)<1200', 'p(99)<2500'],
      // Stop early once the API is clearly failing; latency keeps running for the report
      http_req_failed: [{ threshold: 'rate<0.05', abortOnFail: true, delayAbortEval: '10s' }]
    }
  },

  // Sudden Traffic Surge Spike Profile (80 VUs)
  spike: {
    stages: [
      { duration: '2s', target: 10 },
      { duration: '3s', target: 80 },
      { duration: '5s', target: 80 },
      { duration: '5s', target: 0 }
    ],
    thresholds: {
      http_req_duration: ['p(95)<2000'],
      http_req_failed: ['rate<0.05']
    }
  },

  // Open model (Sprint 11.1): fixed arrival rate, so a slow API drops iterations instead of
  // quietly lowering the load. Spread into a scenario's options; the script must export `browse`.
  throughput: {
    scenarios: {
      browse: {
        executor: 'constant-arrival-rate',
        rate: 50,
        timeUnit: '1s',
        duration: '2m',
        preAllocatedVUs: 50,
        maxVUs: 200,
        exec: 'browse'
      }
    },
    thresholds: { dropped_iterations: ['count<10'], checks: ['rate>0.99'] }
  },

  rampingRps: {
    scenarios: {
      ramp: {
        executor: 'ramping-arrival-rate',
        startRate: 10,
        timeUnit: '1s',
        stages: [
          { target: 50, duration: '1m' },
          { target: 100, duration: '2m' },
          { target: 0, duration: '30s' }
        ],
        preAllocatedVUs: 50,
        maxVUs: 300
      }
    },
    thresholds: { dropped_iterations: ['count<10'], checks: ['rate>0.99'] }
  },

  // Short soak smoke (40s at 15 VUs), the old `soak` topology (Sprint 11.1, US-AF-1113).
  soakSmoke: {
    stages: [
      { duration: '5s', target: 15 },
      { duration: '30s', target: 15 },
      { duration: '5s', target: 0 }
    ],
    thresholds: {
      http_req_duration: ['p(95)<1000'],
      http_req_failed: ['rate<0.02']
    }
  },

  // Real endurance soak: 10 min ramp, 60 min steady at 20 VUs, 5 min ramp-down.
  // SOAK_DURATION overrides the steady phase. scenarios/soak-load.js adds a 1-VU sampler.
  soak: {
    stages: [
      { duration: '10m', target: 20 },
      { duration: __ENV.SOAK_DURATION || '60m', target: 20 },
      { duration: '5m', target: 0 }
    ],
    thresholds: {
      http_req_duration: ['p(95)<300'],
      http_req_failed: ['rate<0.01']
    }
  }
};

/**
 * Standard HTTP Request Headers
 *
 * @param {string} sessionId Unique test session identifier for isolation
 * @param {boolean} bypassChaos Whether to bypass artificial chaos rate-limits and delays
 * @returns {Object} Request headers object
 */
export function getStandardHeaders(sessionId = 'k6-perf-vu', bypassChaos = true) {
  const headers = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
    'x-test-session-id': sessionId
  };

  if (bypassChaos) {
    headers['x-bypass-rate-limit'] = 'true';
    headers['x-bypass-csrf'] = 'true';
  }

  return headers;
}

/**
 * Stable request names for per-endpoint tags and thresholds (Sprint 11.1, US-AF-1112).
 * k6 groups URLs by this `name` tag, so query strings and ids don't split the metrics.
 */
export const ENDPOINTS = {
  catalog: 'GET /api/books',
  search: 'GET /api/books?q',
  detail: 'GET /api/books/:id'
};

/**
 * Returns request params with the k6 `name` tag set.
 *
 * @param {Object} params Existing request params (headers etc.)
 * @param {string} name One of the ENDPOINTS values
 * @returns {Object} New params object with tags.name set
 */
export function withEndpointTag(params, name) {
  return Object.assign({}, params, { tags: Object.assign({}, params.tags, { name }) });
}

/**
 * Builds per-endpoint p95 thresholds, e.g. 'http_req_duration{name:GET /api/books}'.
 *
 * @param {Object<string, string|number>} limitsByName Map of endpoint name to p95 limit in ms
 * @returns {Object} k6 thresholds entries
 */
export function endpointThresholds(limitsByName) {
  const thresholds = {};
  for (const name of Object.keys(limitsByName)) {
    thresholds[`http_req_duration{name:${name}}`] = [`p(95)<${limitsByName[name]}`];
  }
  return thresholds;
}
