import { expect } from 'chai';
import { WebDriver } from 'selenium-webdriver';
import { DriverFactory } from '@core/driver.factory';
import { CheckoutPage } from '@pages/CheckoutPage';
import {
  addBookAndOpenCheckout,
  seedAndLogin,
  setChaos,
  skipUnlessLocalDocker
} from '@utils/parity.util';

describe('BuggyBooks Selenium checkout chaos parity @selenium @chaos', function () {
  this.timeout(120000);
  let driver: WebDriver;

  beforeEach(function () {
    skipUnlessLocalDocker(this);
  });

  afterEach(async () => {
    // docs/intentional_bugs.md §1: a test that turns a chaos knob back off in its own teardown.
    await setChaos({ checkoutFailureRate: 0 }).catch(() => undefined);
    if (driver) await driver.quit();
  });

  it('TC-SEL-014 PAR-12: A failed payment shows an error and a retry succeeds @regression @checkout', async () => {
    driver = await DriverFactory.getDriver();
    const checkoutPage = new CheckoutPage(driver);
    await seedAndLogin(driver);
    await addBookAndOpenCheckout(driver);
    await checkoutPage.waitForShippingStep();
    await checkoutPage.fillShipping('Chaos', 'Tester');
    await checkoutPage.goToPaymentStep();
    await checkoutPage.fillPayment(CheckoutPage.TEST_CARD);

    // Every payment fails only for the one press below; the knob is off again straight after.
    let errorShown: boolean;
    await setChaos({ checkoutFailureRate: 1 });
    try {
      await checkoutPage.submitPaymentOnce();
      errorShown = await checkoutPage.waitForPaymentError();
    } finally {
      await setChaos({ checkoutFailureRate: 0 });
    }
    expect(errorShown, 'payment error banner after a forced gateway failure').to.equal(true);
    expect(await checkoutPage.isOrderConfirmed()).to.equal(false);

    const confirmation = await checkoutPage.placeOrderAndConfirm();
    expect(confirmation).to.match(/Payment Successful|Thank you for your order/);
  });
});
