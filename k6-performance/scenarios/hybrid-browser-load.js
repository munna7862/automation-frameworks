/**
 * Browser + protocol hybrid (Sprint 11.1, US-AF-1114).
 *   api  protocol load: ramping-vus up to HYBRID_API_VUS (default 30) on catalog, search, detail
 *   ui   k6/browser on Google Chrome: HYBRID_UI_VUS (default 2) shoppers sign in, open the
 *        catalog, open a book and add it to the cart, while the API is under load
 *
 * The UI side measures Core Web Vitals under load (browser_web_vital_lcp / _cls).
 * Synthetic users and data only. Runs in the nightly perf job, not on every PR.
 *
 * Env: UI_URL (default http://localhost:5173), HYBRID_RAMP (default 30s),
 *      HYBRID_DURATION (steady phase, default 2m), HYBRID_API_VUS, HYBRID_UI_VUS.
 *      K6_BROWSER_EXECUTABLE_PATH points k6 at Google Chrome (/usr/bin/google-chrome in CI).
 */
import http from 'k6/http';
import { check, sleep } from 'k6';
import { browser } from 'k6/browser';
import { createSummaryHandler } from '../utils/summary-handler.js';
import {
  BASE_URL,
  ENDPOINTS,
  endpointThresholds,
  getStandardHeaders,
  withEndpointTag
} from '../config/options.js';

const UI_URL = (__ENV.UI_URL || 'http://localhost:5173').replace(/\/$/, '');
const RAMP = __ENV.HYBRID_RAMP || '30s';
const STEADY = __ENV.HYBRID_DURATION || '2m';
const API_VUS = Math.max(1, parseInt(__ENV.HYBRID_API_VUS || '30', 10));
const UI_VUS = Math.max(1, parseInt(__ENV.HYBRID_UI_VUS || '2', 10));
const BOOK_ID = '1';
const PASSWORD = 'SyntheticPerf9!';
const SESSION_ID = 'k6-hybrid';

export const options = {
  // p(75) is where Core Web Vitals are judged; keep it in the summary too.
  summaryTrendStats: ['avg', 'min', 'med', 'max', 'p(75)', 'p(90)', 'p(95)'],
  scenarios: {
    api: {
      executor: 'ramping-vus',
      exec: 'api',
      startVUs: 0,
      stages: [
        { duration: RAMP, target: API_VUS },
        { duration: STEADY, target: API_VUS },
        { duration: '10s', target: 0 }
      ]
    },
    ui: {
      executor: 'constant-vus',
      exec: 'ui',
      vus: UI_VUS,
      // Start once the API ramp is done, so the vitals are measured under full load.
      startTime: RAMP,
      duration: STEADY,
      options: {
        browser: { type: 'chromium' }
      }
    }
  },
  thresholds: {
    'http_req_failed{scenario:api}': ['rate<0.01'],
    'checks{scenario:api}': ['rate>0.99'],
    'checks{scenario:ui}': ['rate>0.95'],
    ...endpointThresholds({
      [ENDPOINTS.catalog]: 300,
      [ENDPOINTS.search]: 300,
      [ENDPOINTS.detail]: 300
    }),
    // Google's "good" limits for Core Web Vitals, at the 75th percentile.
    browser_web_vital_lcp: ['p(75)<2500'],
    browser_web_vital_cls: ['p(75)<0.1']
  }
};

function headers() {
  return getStandardHeaders(SESSION_ID);
}

// The browser sends no x-test-session-id, so it sees BuggyBooks' default data store.
// Setup must register shoppers and stock the book there too: a session header would
// put them in an isolated store the browser can't see ("Invalid credentials").
function sharedStoreHeaders() {
  const h = headers();
  delete h['x-test-session-id'];
  return h;
}

export function setup() {
  const params = { headers: sharedStoreHeaders() };
  http.post(
    `${BASE_URL}/api/test/config`,
    JSON.stringify({ checkoutFailureRate: 0, inventoryLockingRate: 0, inventoryDelayMs: 0 }),
    params
  );
  const stock = http.post(
    `${BASE_URL}/api/test/books/${BOOK_ID}/stock`,
    JSON.stringify({ stock: 1000 }),
    params
  );
  check(stock, { 'setup: book stocked': (r) => r.status === 200 });

  // One synthetic shopper per browser VU, registered through the API.
  const runId = String(Date.now()).slice(-7);
  const users = [];
  for (let i = 1; i <= UI_VUS; i++) {
    const username = `hyb${runId}u${i}`;
    const res = http.post(
      `${BASE_URL}/api/register`,
      JSON.stringify({
        username,
        password: PASSWORD,
        email: `${username}@buggybooks.internal`,
        fullName: `Hybrid Shopper ${i}`
      }),
      params
    );
    const ok = check(res, {
      'setup: shopper registered': (r) => r.status === 201 || r.status === 200
    });
    if (!ok) console.warn(`hybrid: register ${username} answered HTTP ${res.status}`);
    users.push(username);
  }
  return { users };
}

export function api() {
  const params = { headers: headers() };
  const list = http.get(`${BASE_URL}/api/books`, withEndpointTag(params, ENDPOINTS.catalog));
  check(list, { 'api: catalog 200': (r) => r.status === 200 });
  const search = http.get(
    `${BASE_URL}/api/books?q=gatsby`,
    withEndpointTag(params, ENDPOINTS.search)
  );
  check(search, { 'api: search 200': (r) => r.status === 200 });
  const detail = http.get(`${BASE_URL}/api/books/2`, withEndpointTag(params, ENDPOINTS.detail));
  check(detail, { 'api: detail 200': (r) => r.status === 200 });
  sleep(0.5);
}

// Logs the first UI failure per VU, so a red run says why in the job log.
let uiFailureNoted = false;

export async function ui(data) {
  const username = data.users[(__VU - 1) % data.users.length];
  const context = await browser.newContext();
  const page = await context.newPage();
  let signedIn = false;
  let detailShown = false;
  let added = false;
  try {
    // The app opens on the catalog; the navbar's Login link opens the sign-in form.
    await page.goto(UI_URL, { waitUntil: 'networkidle' });
    await page.locator("//a[text()='Login']").click();
    await page.locator('.auth-card').waitFor({ state: 'visible', timeout: 15000 });
    await page.locator("input[name='txt_usr_77']").fill(username);
    await page.locator("input[name='txt_pwd_99']").fill(PASSWORD);
    await page.locator("button[name='btn_submit_login_rnd']").click();
    // Signed in when the navbar shows Logout; if the form shows an error instead, report it.
    const outcome = await Promise.race([
      page
        .locator("//button[text()='Logout']")
        .waitFor({ state: 'visible', timeout: 15000 })
        .then(() => 'ok')
        .catch(() => 'no Logout button after 15 s'),
      page
        .locator('.error-banner')
        .waitFor({ state: 'visible', timeout: 15000 })
        .then(async () => `sign-in error: ${await page.locator('.error-banner').textContent()}`)
        .catch(() => 'no Logout button after 15 s')
    ]);
    if (outcome !== 'ok') throw new Error(`${outcome} (at ${page.url()})`);
    signedIn = true;

    // Catalog → detail: the link to the stocked book, as a shopper would click it.
    await page.locator('.info-cell-beta').first().waitFor({ state: 'visible', timeout: 10000 });
    const linkSelector = `.info-cell-beta a[href="/books/${BOOK_ID}"]`;
    if ((await page.$$(linkSelector)).length > 0) {
      await page.locator(linkSelector).click();
    } else {
      // The book isn't on the first catalog page: open its page directly.
      await page.goto(`${UI_URL}/books/${BOOK_ID}`, { waitUntil: 'networkidle' });
    }
    await page.locator('#book-detail-title').waitFor({ state: 'visible', timeout: 10000 });
    detailShown = true;

    await page.locator('#book-detail-add-to-cart').click();
    await page.locator('[role="status"]').first().waitFor({ state: 'visible', timeout: 10000 });
    added = true;
  } catch (err) {
    if (!uiFailureNoted) {
      uiFailureNoted = true;
      console.warn(`hybrid: UI journey for VU ${__VU} stopped: ${String(err).slice(0, 300)}`);
      // One screenshot per VU, uploaded with the reports, so a red run shows what the page looked like.
      await page
        .screenshot({ path: `reports/hybrid-ui-failure-vu${__VU}.png` })
        .catch(() => undefined);
    }
  } finally {
    check(null, {
      'ui: signed in': () => signedIn,
      'ui: book detail shown': () => detailShown,
      'ui: added to cart': () => added
    });
    await page.close();
    await context.close();
  }
  sleep(1);
}

export function teardown() {
  http.post(`${BASE_URL}/api/test/reset`, null, { headers: sharedStoreHeaders() });
}

export const handleSummary = createSummaryHandler({
  jsonFilename: 'perf-summary-hybrid.json',
  htmlFilename: 'report-hybrid.html',
  title: 'Browser + Protocol Hybrid (Google Chrome)'
});
