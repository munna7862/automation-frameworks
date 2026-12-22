import { expect } from '@wdio/globals';
import { CheckoutPage } from '@pages/CheckoutPage';
import {
  addBookAndOpenCheckout,
  clearBrowserState,
  seedAndLogin,
  setChaos,
  skipUnlessLocalDocker
} from '@utils/parity.util';

describe('BuggyBooks WDIO checkout chaos parity @wdio @chaos', function () {
  this.timeout(120000);

  beforeEach(function () {
    skipUnlessLocalDocker(this);
  });

  afterEach(async () => {
    // docs/intentional_bugs.md §1: a test that turns a chaos knob back off in its own teardown.
    await setChaos({ checkoutFailureRate: 0 }).catch(() => undefined);
    await clearBrowserState();
  });

  it('TC-WDIO-015 PAR-12: A failed payment shows an error and a retry succeeds @regression @checkout', async () => {
    const checkoutPage = new CheckoutPage();
    await seedAndLogin();
    await addBookAndOpenCheckout();
    await checkoutPage.fillShippingDetails('Chaos', 'Tester');
    await checkoutPage.fillPaymentDetails(CheckoutPage.DEFAULT_TEST_CARD);

    // Every payment fails only for the one press below; the knob is off again straight after.
    let errorShown: boolean;
    await setChaos({ checkoutFailureRate: 1 });
    try {
      await checkoutPage.clickCompletePayment();
      errorShown = await checkoutPage.waitForPaymentError();
    } finally {
      await setChaos({ checkoutFailureRate: 0 });
    }
    expect(errorShown).toBe(true);
    expect(await checkoutPage.isOrderConfirmed()).toBe(false);

    const confirmation = await checkoutPage.placeOrderAndConfirm();
    expect(confirmation).toMatch(/Payment Successful|Thank you for your order/);
  });
});
