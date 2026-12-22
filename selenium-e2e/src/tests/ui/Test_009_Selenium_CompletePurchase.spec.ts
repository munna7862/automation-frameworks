import { expect } from 'chai';
import { WebDriver } from 'selenium-webdriver';
import { DriverFactory } from '@core/driver.factory';
import { CheckoutPage } from '@pages/CheckoutPage';
import { addBookAndOpenCheckout, seedAndLogin, skipUnlessLocalDocker } from '@utils/parity.util';

describe('BuggyBooks Selenium purchase parity @selenium', function () {
  this.timeout(120000);
  let driver: WebDriver;

  beforeEach(function () {
    skipUnlessLocalDocker(this);
  });

  afterEach(async () => {
    if (driver) await driver.quit();
  });

  it('TC-SEL-012 PAR-09: Complete a purchase and read the Shadow DOM order summary @smoke @checkout @shadow-dom', async () => {
    driver = await DriverFactory.getDriver();
    const checkoutPage = new CheckoutPage(driver);
    await seedAndLogin(driver);
    await addBookAndOpenCheckout(driver);
    await checkoutPage.waitForShippingStep();
    await checkoutPage.fillShipping('Jane', 'Doe');
    await checkoutPage.goToPaymentStep();
    await checkoutPage.fillPayment(CheckoutPage.TEST_CARD);

    // Read the summary on the payment step: the success screen replaces it.
    expect(await checkoutPage.getOrderSummaryTotal()).to.contain('$');

    const confirmation = await checkoutPage.placeOrderAndConfirm();
    expect(confirmation).to.match(/Payment Successful|Thank you for your order/);
  });
});
