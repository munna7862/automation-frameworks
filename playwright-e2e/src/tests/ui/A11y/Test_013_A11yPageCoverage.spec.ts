import { expect } from '@playwright/test';
import { test } from '../../../core/base/base.fixture';
import { envConfig } from '../../../config/env.config';
import { A11yScanner, A11yScanResult } from '../../../core/a11y/a11y.fixture';
import { ProfilePage } from '../../../pages/profile.page';
import { UserFactory, ApiSeeder, createPlaywrightAdapter } from '@automationframeworks/test-data';
import TestData from '../../../test-data/ui/A11y/Test_013_A11yPageCoverage.json';

// Each test starts signed out and signs in its own seeded user, so cart and order
// state never leaks between parallel tests.
test.use({ storageState: { cookies: [], origins: [] } });

/**
 * Fails once, after every scan has run, listing each page's critical/serious violations
 * that are not on src/config/a11y-known-defects.json (those show as annotations).
 */
function expectNoBlockingViolations(results: A11yScanResult[]): void {
  const failing = results.filter((r) => r.blocking.length > 0);
  expect(
    failing.length,
    `Critical/serious WCAG 2.x A/AA violations:\n${failing.map(A11yScanner.describe).join('\n')}`
  ).toBe(0);
}

test.describe('Accessibility Page & State Coverage Suite', () => {
  test('UI-A11Y-01: Public pages pass WCAG 2.2 AA scan @regression @a11y', async ({
    a11y,
    catalogPage,
    signUpPage,
    page
  }) => {
    const results: A11yScanResult[] = [];

    await test.step('Scan catalog', async () => {
      await catalogPage.navigateToCatalog(envConfig.baseUrl);
      await catalogPage.waitForBookCardsVisible();
      results.push(await a11y.scan('catalog'));
    });

    await test.step('Scan search results', async () => {
      await catalogPage.searchBooks(TestData.SEARCH_TERM);
      results.push(await a11y.scan('search-results'));
    });

    await test.step('Scan book detail', async () => {
      await catalogPage.navigateToCatalog(envConfig.baseUrl);
      await catalogPage.clickBookTitle(TestData.BOOK_ID);
      await page.waitForURL(/\/books\//);
      await expect(page.getByRole('main')).toBeVisible();
      results.push(await a11y.scan('book-detail'));
    });

    await test.step('Scan login', async () => {
      await catalogPage.navigateToCatalog(envConfig.baseUrl);
      await catalogPage.clickNavigateLink('Login');
      await signUpPage.waitForAuthCard();
      results.push(await a11y.scan('login'));
    });

    await test.step('Scan register', async () => {
      await catalogPage.navigateToCatalog(envConfig.baseUrl);
      await catalogPage.clickNavigateLink('Sign Up');
      await signUpPage.waitForAuthCard();
      results.push(await a11y.scan('register'));
    });

    expectNoBlockingViolations(results);
  });

  test('UI-A11Y-02: Login error state passes WCAG 2.2 AA scan @regression @a11y', async ({
    a11y,
    catalogPage,
    signUpPage
  }) => {
    await test.step('Submit wrong credentials', async () => {
      await catalogPage.navigateToCatalog(envConfig.baseUrl);
      await catalogPage.clickNavigateLink('Login');
      await signUpPage.enterUsername(TestData.INVALID_LOGIN.username);
      await signUpPage.enterPassword(TestData.INVALID_LOGIN.password);
      await signUpPage.clickSignIn();
      await signUpPage.getErrorBannerText();
    });

    const result = await test.step('Scan login error state', async () => a11y.scan('login-error'));
    expectNoBlockingViolations([result]);
  });

  test('UI-A11Y-03: Cart and checkout states pass WCAG 2.2 AA scan @regression @a11y', async ({
    a11y,
    catalogPage,
    cartPage,
    checkoutPage,
    signUpPage,
    page
  }) => {
    test.setTimeout(90000); // nine scans plus a full checkout
    const results: A11yScanResult[] = [];
    const user = UserFactory.build({ fullName: 'A11y Checkout User' });
    const seeder = new ApiSeeder(createPlaywrightAdapter(page.request, envConfig.apiBaseUrl));

    await test.step('Seed a user and sign in', async () => {
      await seeder.createUser(user);
      await catalogPage.navigateToCatalog(envConfig.baseUrl);
      await catalogPage.clickNavigateLink('Login');
      await signUpPage.login(user.username, user.password);
    });

    await test.step('Scan empty cart', async () => {
      await cartPage.openCart();
      await expect.poll(() => cartPage.isCartEmpty()).toBe(true);
      results.push(await a11y.scan('cart-empty'));
    });

    await test.step('Scan filled cart', async () => {
      await catalogPage.navigateToCatalog(envConfig.baseUrl);
      await catalogPage.addBookToCart(TestData.BOOK_ID);
      await cartPage.openCart();
      await expect.poll(() => cartPage.getCartItemsCount()).toBeGreaterThan(0);
      results.push(await a11y.scan('cart-filled'));
    });

    await test.step('Scan checkout shipping step and its validation errors', async () => {
      await cartPage.clickProceedToCheckout();
      await expect.poll(() => checkoutPage.isShippingStepVisible()).toBe(true);
      results.push(await a11y.scan('checkout-shipping'));
      await checkoutPage.clickNextStepWithoutValidationWait();
      await expect
        .poll(async () => (await checkoutPage.getFieldErrors()).length)
        .toBeGreaterThan(0);
      results.push(await a11y.scan('checkout-shipping-errors'));
    });

    await test.step('Scan checkout payment step and its validation errors', async () => {
      await checkoutPage.fillShippingDetails(
        TestData.SHIPPING.firstName,
        TestData.SHIPPING.lastName
      );
      await expect.poll(() => checkoutPage.isPaymentStepVisible()).toBe(true);
      results.push(await a11y.scan('checkout-payment'));
      await checkoutPage.clickNextStepWithoutValidationWait();
      await expect
        .poll(async () => (await checkoutPage.getFieldErrors()).length)
        .toBeGreaterThan(0);
      results.push(await a11y.scan('checkout-payment-errors'));
    });

    await test.step('Scan order confirmation', async () => {
      await checkoutPage.clickBackStep();
      await checkoutPage.completePaymentSuccessfully(
        TestData.SHIPPING.firstName,
        TestData.SHIPPING.lastName,
        TestData.CARD_NUMBER,
        TestData.CONFIRMATION_TEXT
      );
      results.push(await a11y.scan('order-confirmation'));
    });

    expectNoBlockingViolations(results);
  });

  test('UI-A11Y-04: Account pages and notification centre pass WCAG 2.2 AA scan @regression @a11y', async ({
    a11y,
    catalogPage,
    chaosDashboardPage,
    notificationCenter,
    signUpPage,
    page
  }) => {
    const results: A11yScanResult[] = [];
    const profilePage = new ProfilePage(page);
    const user = UserFactory.build({ fullName: 'A11y Account User' });
    const seeder = new ApiSeeder(createPlaywrightAdapter(page.request, envConfig.apiBaseUrl));

    await test.step('Seed a user with one order and sign in', async () => {
      await seeder.createUser(user);
      const session = await seeder.login(user);
      await seeder.addToCart(session, String(TestData.BOOK_ID));
      await seeder.placeOrder(session);
      await catalogPage.navigateToCatalog(envConfig.baseUrl);
      await catalogPage.clickNavigateLink('Login');
      await signUpPage.login(user.username, user.password);
    });

    await test.step('Scan profile with order history', async () => {
      await profilePage.openProfile();
      await profilePage.getProfileInfoText();
      results.push(await a11y.scan('profile'));
    });

    await test.step('Scan notification centre open', async () => {
      await catalogPage.navigateToCatalog(envConfig.baseUrl);
      await notificationCenter.clickBellButton();
      await expect.poll(() => notificationCenter.isDropdownVisible()).toBe(true);
      results.push(await a11y.scan('notification-centre-open'));
    });

    await test.step('Scan chaos dashboard', async () => {
      await chaosDashboardPage.navigateToDashboard(envConfig.baseUrl);
      await expect.poll(() => chaosDashboardPage.isDashboardVisible()).toBe(true);
      results.push(await a11y.scan('chaos-dashboard'));
    });

    expectNoBlockingViolations(results);
  });
});
