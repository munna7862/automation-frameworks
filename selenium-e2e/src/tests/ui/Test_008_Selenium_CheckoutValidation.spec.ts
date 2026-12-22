import { expect } from 'chai';
import { WebDriver } from 'selenium-webdriver';
import { DriverFactory } from '@core/driver.factory';
import { CheckoutPage } from '@pages/CheckoutPage';
import { addBookAndOpenCheckout, seedAndLogin, skipUnlessLocalDocker } from '@utils/parity.util';

describe('BuggyBooks Selenium checkout validation parity @selenium', function () {
  this.timeout(90000);
  let driver: WebDriver;

  beforeEach(function () {
    skipUnlessLocalDocker(this);
  });

  afterEach(async () => {
    if (driver) await driver.quit();
  });

  it('TC-SEL-011 PAR-08: Checkout wizard shows inline validation errors @regression @checkout', async () => {
    driver = await DriverFactory.getDriver();
    const checkoutPage = new CheckoutPage(driver);
    await seedAndLogin(driver);
    await addBookAndOpenCheckout(driver);
    await checkoutPage.waitForShippingStep();

    await checkoutPage.clickNextStep();
    const shippingErrors = await checkoutPage.getFieldErrors();
    expect(shippingErrors).to.include.members([
      'First name is required',
      'Last name is required',
      'Address must be at least 5 characters',
      'City is required'
    ]);

    await checkoutPage.fillShipping('John', 'Doe');
    await checkoutPage.goToPaymentStep();
    await checkoutPage.fillPayment('1234', '99/99', '12');
    await checkoutPage.clickNextStep();
    const paymentErrors = await checkoutPage.getFieldErrors();
    expect(paymentErrors).to.include.members([
      'Credit card must be exactly 16 digits',
      'Expiry date must be in MM/YY format',
      'CVV must be exactly 3 digits'
    ]);
  });
});
