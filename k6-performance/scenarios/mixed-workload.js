/**
 * Mixed workload (Sprint 11.1, US-AF-1112): open-model arrival rates for three user types.
 *   browse   70%  anonymous catalog, search and detail
 *   cart     20%  signed-in user reads and adds to the cart
 *   checkout 10%  signed-in user adds a book and completes checkout
 *
 * Each scenario uses constant-arrival-rate, so a slow API shows up as dropped_iterations
 * instead of silently lowering the load. Synthetic users and data only.
 *
 * Env: MIX_RATE (total iterations/s, default 10), MIX_DURATION (default 30s).
 */
import http from 'k6/http';
import { check, sleep } from 'k6';
import { createSummaryHandler } from '../utils/summary-handler.js';
import {
  BASE_URL,
  ENDPOINTS,
  endpointThresholds,
  getStandardHeaders,
  withEndpointTag
} from '../config/options.js';

const TOTAL_RATE = Math.max(1, parseInt(__ENV.MIX_RATE || '10', 10));
const DURATION = __ENV.MIX_DURATION || '30s';
const CHECKOUT_BOOK_ID = '1';
const SESSION_ID = 'k6-mixed-workload';

const CART_GET = 'GET /api/cart';
const CART_ADD = 'POST /api/cart';
const CART_REMOVE = 'DELETE /api/cart/:id';
const CHECKOUT = 'POST /api/checkout/process';
const REGISTER = 'POST /api/register';
const LOGIN = 'POST /api/login';

function rateFor(share) {
  return Math.max(1, Math.round(TOTAL_RATE * share));
}

function arrival(exec, share, preAllocatedVUs, maxVUs) {
  return {
    executor: 'constant-arrival-rate',
    exec,
    rate: rateFor(share),
    timeUnit: '1s',
    duration: DURATION,
    preAllocatedVUs,
    maxVUs
  };
}

export const options = {
  scenarios: {
    browse: arrival('browse', 0.7, 10, 50),
    cart: arrival('cart', 0.2, 5, 30),
    checkout: arrival('checkout', 0.1, 5, 30)
  },
  thresholds: {
    http_req_failed: ['rate<0.02'],
    checks: ['rate>0.99'],
    // Open-model saturation signal: iterations k6 could not start on time
    dropped_iterations: ['count<10'],
    ...endpointThresholds({
      [ENDPOINTS.catalog]: 300,
      [ENDPOINTS.search]: 300,
      [ENDPOINTS.detail]: 300,
      [CART_GET]: 500,
      [CART_ADD]: 500,
      [CART_REMOVE]: 500,
      [CHECKOUT]: 800
    })
  }
};

function readToken(res) {
  try {
    return JSON.parse(res.body).token || '';
  } catch {
    return '';
  }
}

// Logs the first failure per request name, so a red run shows why in the job log.
const reported = {};
function noteFailure(res, name) {
  if (res.status >= 200 && res.status < 300) return;
  if (reported[name]) return;
  reported[name] = true;
  console.warn(`mixed: ${name} answered HTTP ${res.status}: ${String(res.body).slice(0, 160)}`);
}

function headers() {
  const base = getStandardHeaders(SESSION_ID);
  // The API reads a bearer token; k6's cookie jar doesn't carry the session on plain http.
  if (authToken) base.Authorization = `Bearer ${authToken}`;
  return base;
}

export function setup() {
  const params = { headers: headers() };
  http.post(
    `${BASE_URL}/api/test/config`,
    JSON.stringify({ checkoutFailureRate: 0, inventoryLockingRate: 0, inventoryDelayMs: 0 }),
    params
  );
  const stockRes = http.post(
    `${BASE_URL}/api/test/books/${CHECKOUT_BOOK_ID}/stock`,
    JSON.stringify({ stock: 1000 }),
    params
  );
  check(stockRes, { 'setup: checkout book stocked': (r) => r.status === 200 });
  return { runId: String(Date.now()).slice(-7) };
}

// One synthetic account per VU, registered and signed in on its first cart or
// checkout iteration. The login token rides on every later request from that VU.
// Register answers 201 Created; a VU tries once so a failure can't snowball.
let signInTried = false;
let signedIn = false;
let authToken = '';

function ensureSignedIn(data) {
  if (signInTried) return signedIn;
  signInTried = true;
  const credentials = { username: `mix${data.runId}v${__VU}`, password: 'SyntheticPerf9!' };
  const reg = http.post(
    `${BASE_URL}/api/register`,
    JSON.stringify(Object.assign({ fullName: `Mixed Load VU ${__VU}` }, credentials)),
    withEndpointTag({ headers: headers() }, REGISTER)
  );
  const registered = check(reg, {
    'register: synthetic user created': (r) => r.status === 201 || r.status === 200
  });
  if (!registered) {
    console.warn(`mixed: register failed for VU ${__VU} with HTTP ${reg.status}`);
    return false;
  }
  const login = http.post(
    `${BASE_URL}/api/login`,
    JSON.stringify(credentials),
    withEndpointTag({ headers: headers() }, LOGIN)
  );
  signedIn = check(login, {
    'login: synthetic user signed in': (r) => r.status === 200 && !!readToken(r)
  });
  authToken = readToken(login);
  if (!signedIn) console.warn(`mixed: login failed for VU ${__VU} with HTTP ${login.status}`);
  return signedIn;
}

export function browse() {
  const params = { headers: headers() };
  const list = http.get(`${BASE_URL}/api/books`, withEndpointTag(params, ENDPOINTS.catalog));
  check(list, { 'browse: catalog 200': (r) => r.status === 200 });
  const search = http.get(
    `${BASE_URL}/api/books?q=gatsby`,
    withEndpointTag(params, ENDPOINTS.search)
  );
  check(search, { 'browse: search 200': (r) => r.status === 200 });
  const detail = http.get(`${BASE_URL}/api/books/2`, withEndpointTag(params, ENDPOINTS.detail));
  check(detail, { 'browse: detail 200': (r) => r.status === 200 });
}

export function cart(data) {
  if (!ensureSignedIn(data)) return;
  const params = { headers: headers() };
  const view = http.get(`${BASE_URL}/api/cart`, withEndpointTag(params, CART_GET));
  noteFailure(view, CART_GET);
  check(view, { 'cart: view 200': (r) => r.status === 200 });
  const add = http.post(
    `${BASE_URL}/api/cart`,
    JSON.stringify({ bookId: '2' }),
    withEndpointTag(params, CART_ADD)
  );
  noteFailure(add, CART_ADD);
  check(add, { 'cart: add 200': (r) => r.status === 200 });
  // Shoppers who don't buy put the book back, so the cart stays one item deep.
  const remove = http.del(`${BASE_URL}/api/cart/2`, null, withEndpointTag(params, CART_REMOVE));
  noteFailure(remove, CART_REMOVE);
  check(remove, { 'cart: remove 200': (r) => r.status === 200 });
}

export function checkout(data) {
  if (!ensureSignedIn(data)) return;
  const params = { headers: headers() };
  const add = http.post(
    `${BASE_URL}/api/cart`,
    JSON.stringify({ bookId: CHECKOUT_BOOK_ID }),
    withEndpointTag(params, CART_ADD)
  );
  noteFailure(add, CART_ADD);
  check(add, { 'checkout: add 200': (r) => r.status === 200 });
  sleep(0.1);
  const res = http.post(
    `${BASE_URL}/api/checkout/process`,
    JSON.stringify({
      firstName: 'Mixed',
      lastName: `LoadVU${__VU}`,
      creditCard: '1234567812345678'
    }),
    withEndpointTag(params, CHECKOUT)
  );
  noteFailure(res, CHECKOUT);
  check(res, {
    'checkout: 200': (r) => r.status === 200,
    'checkout: order created': (r) => {
      try {
        const body = JSON.parse(r.body);
        return body.success === true && !!body.orderId;
      } catch {
        return false;
      }
    }
  });
}

export function teardown() {
  http.post(`${BASE_URL}/api/test/reset`, null, { headers: headers() });
}

export const handleSummary = createSummaryHandler({
  jsonFilename: 'perf-summary-mixed.json',
  htmlFilename: 'report-mixed.html',
  title: 'Mixed Workload (open model, 70/20/10)'
});
