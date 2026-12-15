import { expect } from '@playwright/test';
import { test } from '../../../core/base/base.fixture';
import { envConfig } from '../../../config/env.config';
import { FocusStop, KeyboardNavigator } from '../../../core/a11y/keyboard.navigator';
import { CheckoutPage } from '../../../pages/checkout.page';
import { UserFactory, ApiSeeder, createPlaywrightAdapter } from '@automationframeworks/test-data';
import TestData from '../../../test-data/ui/A11y/Test_012_KeyboardNavigation.json';

// The journey signs in its own seeded user with the keyboard, so it starts signed out.
test.use({ storageState: { cookies: [], origins: [] } });

/** Every stop on the way to a target must show a focus ring and follow the tab order. */
function expectAccessibleStops(where: string, stops: FocusStop[]): void {
  const noRing = stops.filter((s) => s.label !== 'body' && !s.hasVisibleIndicator);
  const outOfOrder = stops.filter((s) => !s.inDocumentOrder);
  expect(
    noRing.map((s) => s.label),
    `${where}: focused without a visible indicator`
  ).toEqual([]);
  expect(
    outOfOrder.map((s) => s.label),
    `${where}: focus jumped against the DOM order`
  ).toEqual([]);
}

/**
 * Presses Space on Complete Payment until the order is confirmed. The payment API is
 * intentionally flaky, so a failed attempt is retried by keyboard too.
 *
 * BuggyBooks can submit the payment as soon as Enter is pressed on the payment step's
 * Next Step (the button becomes the form's submit button mid-keypress), so a payment
 * may already be in flight here. Each attempt first waits for the checkout to settle:
 * either the order is confirmed or Complete Payment is back on screen (while a payment
 * is processing the button reads "Processing..." instead).
 */
async function payByKeyboard(kb: KeyboardNavigator, checkoutPage: CheckoutPage): Promise<void> {
  const complete = checkoutPage.getCompletePaymentTarget();
  for (let attempt = 1; attempt <= TestData.MAX_PAYMENT_ATTEMPTS; attempt++) {
    await expect
      .poll(
        async () =>
          (await checkoutPage.isOrderConfirmationVisible()) || (await complete.isVisible()),
        { timeout: 20000 }
      )
      .toBe(true);
    if (await checkoutPage.isOrderConfirmationVisible()) return;
    if (!(await kb.isFocused(complete))) {
      const forward = await kb.tabTo(complete).catch(() => null);
      const stops = forward ?? (await kb.tabTo(complete, { reverse: true }));
      expectAccessibleStops(`confirm > Complete Payment (attempt ${attempt})`, stops);
    }
    await kb.activate('Space');
    await expect
      .poll(
        async () =>
          (await checkoutPage.isOrderConfirmationVisible()) ||
          (await checkoutPage.isPaymentErrorVisible()),
        { timeout: 20000 }
      )
      .toBe(true);
  }
}

test.describe('Keyboard-Only Navigation Suite', () => {
  test('UI-KBD-01: Login, add to cart and checkout with the keyboard only @regression @a11y', async ({
    page,
    catalogPage,
    signUpPage,
    cartPage,
    checkoutPage
  }) => {
    test.setTimeout(120000);
    const kb = new KeyboardNavigator(page);
    const user = UserFactory.build({ fullName: 'Keyboard Only User' });
    const seeder = new ApiSeeder(createPlaywrightAdapter(page.request, envConfig.apiBaseUrl));

    await test.step('Seed a user and open the catalog', async () => {
      await seeder.createUser(user);
      await catalogPage.navigateToCatalog(envConfig.baseUrl);
      await catalogPage.waitForBookCardsVisible();
    });

    await test.step('Tab to the Login link and press Enter', async () => {
      expectAccessibleStops(
        'catalog > Login',
        await kb.tabTo(catalogPage.getNavLinkTarget('Login'))
      );
      await kb.activate('Enter');
      await expect.poll(() => signUpPage.isSignInPageLoaded()).toBe(true);
    });

    await test.step('Fill the login form in tab order and submit with Enter', async () => {
      const login = signUpPage.getLoginKeyboardTargets();
      expectAccessibleStops('login > username', await kb.tabTo(login.username));
      await kb.type(user.username);
      expectAccessibleStops('login > password', await kb.tabTo(login.password, { maxPresses: 1 }));
      await kb.type(user.password);
      expectAccessibleStops('login > Sign In', await kb.tabTo(login.signIn, { maxPresses: 1 }));
      await kb.activate('Enter');
      await catalogPage.waitForBookCardsVisible();
    });

    await test.step('Tab to Add to Cart and press Enter', async () => {
      const addToCart = catalogPage.getAddToCartTarget(TestData.BOOK_ID);
      await expect.poll(() => addToCart.isVisible()).toBe(true);
      expectAccessibleStops('catalog > Add to Cart', await kb.tabTo(addToCart));
      await kb.activate('Enter');
      await catalogPage.waitForCartStatusMessage(TestData.CART_ADDED_MESSAGE);
    });

    await test.step('Shift+Tab back to the Cart link and press Enter', async () => {
      expectAccessibleStops(
        'catalog > Cart (backwards)',
        await kb.tabTo(catalogPage.getNavLinkTarget('Cart'), { reverse: true })
      );
      await kb.activate('Enter');
      await expect.poll(() => cartPage.getCartItemsCount()).toBeGreaterThan(0);
    });

    await test.step('Tab to Proceed to Checkout and press Enter', async () => {
      expectAccessibleStops(
        'cart > Proceed to Checkout',
        await kb.tabTo(cartPage.getProceedToCheckoutTarget())
      );
      await kb.activate('Enter');
      await expect.poll(() => checkoutPage.isShippingStepVisible()).toBe(true);
    });

    await test.step('Fill shipping in tab order and press Enter on Next Step', async () => {
      const values = [
        TestData.SHIPPING.firstName,
        TestData.SHIPPING.lastName,
        CheckoutPage.DEFAULT_SHIPPING_ADDRESS,
        CheckoutPage.DEFAULT_SHIPPING_CITY
      ];
      const fields = checkoutPage.getShippingKeyboardTargets();
      for (const [i, field] of fields.entries()) {
        // The first field may be several stops away; each later one is the very next stop.
        const stops = await kb.tabTo(field, i === 0 ? {} : { maxPresses: 1 });
        expectAccessibleStops(`shipping field ${i + 1}`, stops);
        await kb.type(values[i]);
      }
      expectAccessibleStops(
        'shipping > Next Step',
        await kb.tabTo(checkoutPage.getNextStepTarget())
      );
      await kb.activate('Enter');
      await expect.poll(() => checkoutPage.isPaymentStepVisible()).toBe(true);
    });

    await test.step('Fill payment in tab order and press Enter on Next Step', async () => {
      const values = [TestData.CARD_NUMBER, TestData.EXPIRY, TestData.CVV];
      const fields = checkoutPage.getPaymentKeyboardTargets();
      for (const [i, field] of fields.entries()) {
        const stops = await kb.tabTo(field, i === 0 ? {} : { maxPresses: 1 });
        expectAccessibleStops(`payment field ${i + 1}`, stops);
        await kb.type(values[i]);
      }
      expectAccessibleStops(
        'payment > Next Step',
        await kb.tabTo(checkoutPage.getNextStepTarget())
      );
      await kb.activate('Enter');
    });

    await test.step('Press Space on Complete Payment until the order is confirmed', async () => {
      await payByKeyboard(kb, checkoutPage);
      await expect.poll(() => checkoutPage.isOrderConfirmationVisible()).toBe(true);
    });
  });

  test('UI-KBD-02: Catalog has no keyboard traps @regression @a11y', async ({
    page,
    catalogPage
  }) => {
    const kb = new KeyboardNavigator(page);

    await test.step('Open the catalog', async () => {
      await catalogPage.navigateToCatalog(envConfig.baseUrl);
      await catalogPage.waitForBookCardsVisible();
    });

    await test.step('Tab through the page and check focus always moves on', async () => {
      const trap = await kb.findTrap(TestData.TRAP_SWEEP_PRESSES);
      expect(trap, 'An element kept focus after Tab (keyboard trap)').toBeNull();
    });
  });
});
