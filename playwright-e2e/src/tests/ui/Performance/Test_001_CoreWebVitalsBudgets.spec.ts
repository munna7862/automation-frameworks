import { expect, APIRequestContext } from '@playwright/test';
import { test } from '../../../core/base/base.fixture';
import { envConfig } from '../../../config/env.config';
import { VitalsSample } from '../../../core/perf/web-vitals.fixture';
import { UserFactory, ApiSeeder, createPlaywrightAdapter } from '@automationframeworks/test-data';
import Budgets from '../../../config/perf-budgets.json';
import TestData from '../../../test-data/ui/Performance/Test_001_CoreWebVitalsBudgets.json';

const CONFIG_URL = `${envConfig.apiBaseUrl}/api/test/config`;
const base = envConfig.baseUrl.replace(/\/+$/, '');

// Each test signs in its own seeded user where it needs one.
test.use({ storageState: { cookies: [], origins: [] } });

async function setVisualChaos(request: APIRequestContext, state: boolean): Promise<void> {
  const res = await request.post(CONFIG_URL, {
    data: state ? TestData.ENABLE_VISUAL_CHAOS : TestData.DISABLE_VISUAL_CHAOS
  });
  expect(res.ok()).toBe(true);
}

/** Fails once with every metric over budget, after all pages are measured. */
function expectWithinBudgets(results: Record<string, VitalsSample>): void {
  const over: string[] = [];
  for (const [page, s] of Object.entries(results)) {
    if (s.lcp > Budgets.budgets.lcp) over.push(`${page}: LCP ${s.lcp} ms > ${Budgets.budgets.lcp}`);
    if (s.cls > Budgets.budgets.cls) over.push(`${page}: CLS ${s.cls} > ${Budgets.budgets.cls}`);
    if (s.ttfb > Budgets.budgets.ttfb)
      over.push(`${page}: TTFB ${s.ttfb} ms > ${Budgets.budgets.ttfb}`);
    if (s.inp !== null && s.inp > Budgets.budgets.inp)
      over.push(`${page}: INP ${s.inp} ms > ${Budgets.budgets.inp}`);
  }
  expect(over, `Core Web Vitals over budget (median of ${Budgets.runs} runs)`).toEqual([]);
}

test.describe('Core Web Vitals Budgets Suite', () => {
  test.afterEach(async ({ request }) => {
    await setVisualChaos(request, false);
  });

  test('UI-PERF-01: Catalog and book detail meet Web Vitals budgets @perf-ui @regression', async ({
    vitals,
    catalogPage,
    bookDetailPage
  }) => {
    test.setTimeout(90000);
    const results: Record<string, VitalsSample> = {};

    await test.step('Measure catalog with a scripted search click (INP)', async () => {
      results.catalog = await vitals.measure('catalog', `${base}/`, {
        runs: Budgets.runs,
        ready: () => catalogPage.waitForBookCardsVisible(),
        interact: async () => {
          await catalogPage.enterSearchTerm(TestData.SEARCH_TERM);
          await catalogPage.clickSearchButton();
        }
      });
    });

    await test.step('Measure book detail', async () => {
      results['book-detail'] = await vitals.measure(
        'book-detail',
        `${base}/books/${TestData.BOOK_ID}`,
        { runs: Budgets.runs, ready: async () => void (await bookDetailPage.getBookTitle()) }
      );
    });

    expectWithinBudgets(results);
  });

  test('UI-PERF-02: Cart and checkout meet Web Vitals budgets @perf-ui @regression', async ({
    vitals,
    catalogPage,
    cartPage,
    checkoutPage,
    signUpPage,
    page
  }) => {
    test.setTimeout(90000);
    const results: Record<string, VitalsSample> = {};
    const user = UserFactory.build({ fullName: 'Web Vitals User' });
    const seeder = new ApiSeeder(createPlaywrightAdapter(page.request, envConfig.apiBaseUrl));

    await test.step('Seed a user with one cart item and sign in', async () => {
      await seeder.createUser(user);
      const session = await seeder.login(user);
      await seeder.addToCart(session, String(TestData.BOOK_ID));
      await catalogPage.navigateToCatalog(envConfig.baseUrl);
      await catalogPage.clickNavigateLink('Login');
      await signUpPage.login(user.username, user.password);
    });

    await test.step('Measure cart', async () => {
      results.cart = await vitals.measure('cart', `${base}/cart`, {
        runs: Budgets.runs,
        ready: () => expect.poll(() => cartPage.getCartItemsCount()).toBeGreaterThan(0)
      });
    });

    await test.step('Measure checkout step 1 (shipping)', async () => {
      results['checkout-shipping'] = await vitals.measure('checkout-shipping', `${base}/checkout`, {
        runs: Budgets.runs,
        ready: () => expect.poll(() => checkoutPage.isShippingStepVisible()).toBe(true)
      });
    });

    expectWithinBudgets(results);
  });

  test('UI-PERF-03: Visual chaos pushes CLS over budget @perf-ui @regression @chaos', async ({
    vitals,
    catalogPage,
    request
  }) => {
    await test.step('Load catalog with visual chaos off', async () => {
      await setVisualChaos(request, false);
      await vitals.install();
      await catalogPage.navigateToCatalog(envConfig.baseUrl);
      await catalogPage.waitForBookCardsVisible();
    });

    await test.step('Switch visual chaos on while the page is open', async () => {
      // The app polls its chaos config every 3 s, so the layout changes after load,
      // which is exactly the kind of unexpected shift CLS should catch.
      await setVisualChaos(request, true);
      await catalogPage.waitForVisualChaosActive();
    });

    await test.step('Assert CLS exceeds the budget', async () => {
      await expect
        .poll(async () => (await vitals.read()).cls, {
          message: `CLS should exceed ${Budgets.budgets.cls} once visual chaos shifts the layout`,
          timeout: 5000
        })
        .toBeGreaterThan(Budgets.budgets.cls);
    });
  });

  test('UI-PERF-04: Catalog under Slow 4G is reported @perf-ui @regression', async ({
    vitals,
    catalogPage,
    page
  }) => {
    test.setTimeout(120000);
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Network.enable');
    await cdp.send('Network.emulateNetworkConditions', TestData.SLOW_4G);

    const result =
      await test.step('Measure catalog on Slow 4G (report only, no budget)', async () =>
        vitals.measure('catalog-slow-4g', `${base}/`, {
          runs: 1,
          ready: () => catalogPage.waitForBookCardsVisible()
        }));
    expect(result.lcp, 'LCP should be recorded under Slow 4G').toBeGreaterThan(0);
    await cdp.detach();
  });
});
