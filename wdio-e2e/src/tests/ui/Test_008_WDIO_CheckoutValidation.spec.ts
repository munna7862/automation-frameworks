import { expect } from '@wdio/globals';
import { CheckoutPage } from '@pages/CheckoutPage';
import {
  addBookAndOpenCheckout,
  clearBrowserState,
  seedAndLogin,
  skipUnlessLocalDocker
} from '@utils/parity.util';

describe('BuggyBooks WDIO checkout validation parity @wdio', function () {
  this.timeout(90000);

  beforeEach(function () {
    skipUnlessLocalDocker(this);
  });

  afterEach(async () => {
    await clearBrowserState();
  });

  it('TC-WDIO-013 PAR-08: Checkout wizard shows inline validation errors @regression @checkout', async () => {
    const checkoutPage = new CheckoutPage();
    await seedAndLogin();
    await addBookAndOpenCheckout();

    await checkoutPage.clickNextStep();
    const shippingErrors = await checkoutPage.getFieldErrors();
    expect(shippingErrors).toEqual(
      expect.arrayContaining([
        'First name is required',
        'Last name is required',
        'Address must be at least 5 characters',
        'City is required'
      ])
    );

    await checkoutPage.fillShippingDetails('John', 'Doe');
    expect(await checkoutPage.isPaymentStepVisible()).toBe(true);
    await checkoutPage.fillPaymentDetails('1234', '99/99', '12');
    await checkoutPage.clickNextStep();
    const paymentErrors = await checkoutPage.getFieldErrors();
    expect(paymentErrors).toEqual(
      expect.arrayContaining([
        'Credit card must be exactly 16 digits',
        'Expiry date must be in MM/YY format',
        'CVV must be exactly 3 digits'
      ])
    );
  });
});
