import { expect } from '@playwright/test';
import { test } from '../../../core/base/base.fixture';
import { envConfig } from '../../../config/env.config';

// Sprint 10.3 PAR-12 (Playwright side): docs/intentional_bugs.md §3.1. The browser and the
// `request` fixture share this test's x-test-session-id, so the chaos knob below applies to this
// test's session only and can't fail a payment in a parallel test.
const CONFIG_URL = `${envConfig.apiBaseUrl}/api/test/config`;

test.use({ storageState: { cookies: [], origins: [] } });

test.describe('Checkout chaos resilience', () => {
  test.afterEach(async ({ request }) => {
    await request.post(CONFIG_URL, { data: { checkoutFailureRate: 0 } });
  });

  test(
    'UI_CHAOS_01: A failed payment shows an error and a retry succeeds @regression',
    { tag: '@PAR-12' },
    async ({ signUpPage, catalogPage, cartPage, checkoutPage, commonFunctions, page, request }) => {
      test.setTimeout(90000);
      const testUser = 'chaos_user_' + commonFunctions.generateRandomString(6);

      await test.step('Register, add a book and open checkout', async () => {
        await page.goto(envConfig.baseUrl);
        await signUpPage.clickSignUp();
        await signUpPage.registerNewUser(
          `Full ${testUser}`,
          testUser,
          'Password123!',
          'Password123!'
        );
        await catalogPage.navigateToCatalog(envConfig.baseUrl);
        await catalogPage.getBooksCount();
        await catalogPage.addBookToCart(1);
        await cartPage.openCart();
        await cartPage.proceedToCheckout();
      });

      await test.step('Fill shipping and payment', async () => {
        await checkoutPage.fillShippingDetails('Chaos', 'Tester');
        await checkoutPage.fillPaymentDetails('4532015112830366');
      });

      await test.step('Pay while the gateway fails: the error banner shows', async () => {
        const res = await request.post(CONFIG_URL, { data: { checkoutFailureRate: 1 } });
        expect(res.ok()).toBe(true);
        try {
          await checkoutPage.clickFinalSubmit();
          await expect
            .poll(() => checkoutPage.isPaymentErrorVisible(), { timeout: 20000 })
            .toBe(true);
        } finally {
          await request.post(CONFIG_URL, { data: { checkoutFailureRate: 0 } });
        }
        expect(await checkoutPage.isOrderConfirmationVisible()).toBe(false);
      });

      await test.step('Retry once the gateway recovers: the order goes through', async () => {
        for (let attempt = 1; attempt <= 3; attempt++) {
          if (await checkoutPage.isOrderConfirmationVisible()) break;
          await checkoutPage.clickFinalSubmit();
          const confirmed = await expect
            .poll(() => checkoutPage.isOrderConfirmationVisible(), { timeout: 20000 })
            .toBe(true)
            .then(() => true)
            .catch(() => false);
          if (confirmed) break;
        }
        await checkoutPage.waitForOrderConfirmationMessage('Payment Successful');
      });
    }
  );
});
