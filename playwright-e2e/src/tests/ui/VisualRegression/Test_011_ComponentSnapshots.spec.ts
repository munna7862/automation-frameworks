import * as path from 'path';
import { randomBytes } from 'crypto';
import { expect, type APIRequestContext } from '@playwright/test';
import { test } from '../../../core/base/base.fixture';
import { envConfig } from '../../../config/env.config';

/**
 * Component-level visual snapshots (Sprint 10.2, US-AF-1025): one book card, the cart
 * summary and the `<order-summary-box>` Web Component. Element screenshots keep each
 * baseline small and unaffected by changes elsewhere on the page.
 *
 * Baselines are written by the "Visual Baselines" workflow on the nightly's own runner.
 */

type ComponentSnapshotTestData = {
  user: { fullName: string; password: string };
  book: { searchTerm: string; bookId: number };
  shipping: { firstName: string; lastName: string };
};

const TestData = require(
  path.join(__dirname, '../../../test-data/ui/VisualRegression/Test_011_ComponentSnapshots.json')
) as ComponentSnapshotTestData;

const CONFIG_URL = `${envConfig.apiBaseUrl}/api/test/config`;
const RESET_URL = `${envConfig.apiBaseUrl}/api/test/reset`;

// Hidden only while the screenshot is taken: the sticky nav bar can sit over an element that
// the screenshot scrolls under it, and toasts slide in over the cart at unpredictable times.
const SNAPSHOT_STYLE = [
  'header.glass-nav { visibility: hidden !important; }',
  'div:has(> div[role="status"]), div[role="status"] { visibility: hidden !important; }'
].join('\n');

const SNAPSHOT_OPTIONS = {
  maxDiffPixelRatio: 0.05,
  threshold: 0.2,
  animations: 'disabled',
  style: SNAPSHOT_STYLE
} as const;

async function ensureVisualChaosOff(request: APIRequestContext): Promise<void> {
  await request.post(CONFIG_URL, { data: { visualChaos: false } });
  await expect
    .poll(
      async () => {
        const res = await request.get(CONFIG_URL);
        if (!res.ok()) return undefined;
        const data = await res.json();
        return data.visualChaos ?? data.config?.visualChaos;
      },
      { message: 'Waiting for visualChaos to be off', timeout: 10_000, intervals: [100, 300] }
    )
    .toBe(false);
}

test.describe('Visual Regression: component snapshots', () => {
  test.setTimeout(90_000);
  test.skip(
    ({ browserName, isMobile }) => browserName !== 'chromium' || isMobile,
    'Visual baselines are calibrated for desktop Google Chrome'
  );
  test.skip(
    process.platform !== 'linux',
    'Visual baselines are Linux-only. Regenerate them with the Visual Baselines workflow.'
  );

  // A fresh user per run, so the cart holds exactly the one book this spec adds.
  test.use({ storageState: { cookies: [], origins: [] } });

  test.afterEach(async ({ request }) => {
    await request.post(RESET_URL);
  });

  test('VIS_COMP_01: Book card, cart summary and order summary box snapshots @regression @visual', async ({
    request,
    signUpPage,
    catalogPage,
    cartPage,
    checkoutPage
  }) => {
    const masks = catalogPage.getVisualMasks();

    await test.step('Ensure visualChaos is off and sign in a fresh user', async () => {
      await ensureVisualChaosOff(request);
      const username = `visual_${Date.now()}_${randomBytes(3).toString('hex')}`;
      const res = await request.post(`${envConfig.apiBaseUrl}/api/register`, {
        data: { username, password: TestData.user.password, fullName: TestData.user.fullName }
      });
      expect(res.ok(), 'Registering the synthetic snapshot user').toBeTruthy();
      await catalogPage.navigateToCatalog(envConfig.baseUrl);
      await catalogPage.clickNavigateLink('Login');
      await signUpPage.login(username, TestData.user.password);
      await catalogPage.clickNavigateLink('Catalog');
    });

    await test.step('Book card matches its baseline', async () => {
      await catalogPage.searchBooks(TestData.book.searchTerm);
      const card = catalogPage.getBookCard(TestData.book.bookId);
      await expect(card).toBeVisible();
      await expect(card).toHaveScreenshot('book-card.png', { ...SNAPSHOT_OPTIONS, mask: masks });
    });

    await test.step('Cart summary matches its baseline', async () => {
      await catalogPage.addBookToCart(TestData.book.bookId);
      await cartPage.openCart();
      const summary = cartPage.getCartSummaryRegion();
      await expect(summary).toBeVisible();
      await expect(summary).toHaveScreenshot('cart-summary.png', {
        ...SNAPSHOT_OPTIONS,
        mask: masks
      });
    });

    await test.step('Order summary box matches its baseline', async () => {
      await cartPage.proceedToCheckout();
      await checkoutPage.fillShippingDetails(
        TestData.shipping.firstName,
        TestData.shipping.lastName
      );
      // Stop on the payment step: going further places the order and removes the summary.
      const box = checkoutPage.getOrderSummaryBox();
      await expect(box).toBeVisible();
      await expect(box).toHaveScreenshot('order-summary-box.png', {
        ...SNAPSHOT_OPTIONS,
        mask: masks
      });
    });
  });
});
