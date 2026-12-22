import { By } from 'selenium-webdriver';
import { BasePage } from '@core/base/base.page';

/**
 * Sprint 10.3 US-AF-1031: the BuggyBooks checkout wizard (shipping, payment, confirm) for Selenium.
 * Locators match the Playwright and WDIO page objects so the parity specs read the same.
 */
export class CheckoutPage extends BasePage {
  public static readonly DEFAULT_ADDRESS = '123 Buggy Lane';
  public static readonly DEFAULT_CITY = 'Stack City';
  public static readonly TEST_CARD = '4532015112830366';

  private readonly firstName = By.css('input[name="txt_f1"], input[name="firstName"]');
  private readonly lastName = By.css('input[name="txt_f2"], input[name="lastName"]');
  private readonly address = By.css(
    'input[name="txt_addr_12"], input[placeholder="123 Buggy Lane"]'
  );
  private readonly city = By.css('input[name="txt_city_34"], input[placeholder="Stack City"]');
  private readonly cardNumber = By.css(
    'input[name="creditCard"], input[name="txt_c99"], input[placeholder="16-digit card number"]'
  );
  private readonly expiry = By.css('input[name="txt_exp_56"], input[placeholder="MM/YY"]');
  private readonly cvv = By.css('input[name="txt_cvv_78"], input[placeholder="3 digits"]');
  private readonly nextButton = By.css('button#wizard-next-btn');
  private readonly submitButton = By.css(
    'button.primary-x2, button.submit-action-btn, button[name="btn_submit_rnd"]'
  );
  private readonly fieldErrors = By.css('.field-error-msg');
  private readonly errorBanner = By.css('.error-banner');
  private readonly orderSummaryHost = By.css('order-summary-box');
  private readonly main = By.css('main');

  public async waitForShippingStep(): Promise<void> {
    await this.waitForVisible(this.firstName);
  }

  public async fillShipping(
    firstName: string,
    lastName: string,
    address = CheckoutPage.DEFAULT_ADDRESS,
    city = CheckoutPage.DEFAULT_CITY
  ): Promise<void> {
    await this.logMessage('INFO', `Entering shipping details for ${firstName} ${lastName}`);
    await this.clearAndSetInputValue(this.firstName, firstName);
    await this.clearAndSetInputValue(this.lastName, lastName);
    await this.clearAndSetInputValue(this.address, address);
    await this.clearAndSetInputValue(this.city, city);
  }

  public async fillPayment(cardNumber: string, expiry = '12/30', cvv = '123'): Promise<void> {
    await this.logMessage('INFO', 'Entering payment details');
    await this.clearAndSetInputValue(this.cardNumber, cardNumber);
    await this.clearAndSetInputValue(this.expiry, expiry);
    await this.clearAndSetInputValue(this.cvv, cvv);
  }

  public async clickNextStep(): Promise<void> {
    await this.doClick(this.nextButton, 'Clicking Next Step in the checkout wizard');
  }

  /** Advances from shipping to payment and waits for the card field. */
  public async goToPaymentStep(): Promise<void> {
    await this.clickNextStep();
    await this.waitForVisible(this.cardNumber, 15000);
  }

  public async isPaymentStepVisible(): Promise<boolean> {
    return this.doesElementExist(this.cardNumber);
  }

  /** Waits for at least one inline validation message, then returns them all. */
  public async getFieldErrors(): Promise<string[]> {
    await this.waitForVisible(this.fieldErrors, 10000);
    const elements = await this.driver.findElements(this.fieldErrors);
    return Promise.all(elements.map((element) => element.getText()));
  }

  /** Reads the total inside the open Shadow DOM of `<order-summary-box>`. */
  public async getOrderSummaryTotal(): Promise<string> {
    await this.logMessage('INFO', 'Reading the total inside <order-summary-box> (Shadow DOM)');
    let total = '';
    await this.driver.wait(
      async () => {
        try {
          // Re-query the host each time: React can replace it between lookups.
          const host = await this.driver.findElement(this.orderSummaryHost);
          const shadowRoot = await host.getShadowRoot();
          const nodes = await shadowRoot.findElements(
            By.css('.total-amount, .summary-total, .summary-box, p')
          );
          if (nodes.length === 0) return false;
          total = await nodes[0].getText();
          return total.includes('$');
        } catch {
          return false;
        }
      },
      15000,
      'Could not read the total inside <order-summary-box>'
    );
    return total;
  }

  public async isOrderConfirmed(): Promise<boolean> {
    const text = await this.getMainText();
    return text.includes('Payment Successful') || text.includes('Thank you for your order');
  }

  public async isPaymentErrorVisible(): Promise<boolean> {
    return this.doesElementExist(this.errorBanner);
  }

  public async getMainText(): Promise<string> {
    try {
      const main = await this.driver.findElement(this.main);
      return (await main.getText()).replace(/\s+/g, ' ').trim();
    } catch {
      return '';
    }
  }

  /**
   * Presses the wizard's next or submit button once. BuggyBooks puts Next and Complete Payment
   * in the same slot, so the Next press on the payment step can itself place the order.
   */
  public async submitPaymentOnce(): Promise<void> {
    await this.driver.executeScript(
      'document.querySelectorAll(\'div[role="status"], .react-hot-toast\').forEach((el) => el.remove());'
    );
    if (await this.doesElementExist(this.nextButton)) {
      await this.clickNextStep();
      await this.driver
        .wait(
          async () =>
            (await this.isOrderConfirmed()) || (await this.doesElementExist(this.submitButton)),
          5000
        )
        .catch(() => undefined);
    }
    if (await this.isOrderConfirmed()) return;
    if (await this.doesElementExist(this.submitButton)) {
      await this.clickSubmit();
    }
  }

  public async waitForConfirmation(timeoutMs = 20000): Promise<boolean> {
    return this.driver
      .wait(async () => this.isOrderConfirmed(), timeoutMs)
      .then(() => true)
      .catch(() => false);
  }

  public async waitForPaymentError(timeoutMs = 20000): Promise<boolean> {
    return this.driver
      .wait(async () => this.isPaymentErrorVisible(), timeoutMs)
      .then(() => true)
      .catch(() => false);
  }

  /** Submits until the confirmation shows, retrying a failed payment up to `maxAttempts`. */
  public async placeOrderAndConfirm(maxAttempts = 3): Promise<string> {
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      if (await this.isOrderConfirmed()) break;
      await this.submitPaymentOnce();
      if (await this.waitForConfirmation()) break;
      await this.logMessage('WARN', `Payment attempt ${attempt} did not confirm; retrying`);
    }
    return this.getMainText();
  }

  /**
   * React re-renders the submit button while the wizard settles, so a handle found a moment ago can
   * go stale. Find it fresh on every try, click it, and fall back to a script click past overlays.
   */
  private async clickSubmit(): Promise<void> {
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        const buttons = await this.driver.findElements(this.submitButton);
        const visible = [];
        for (const candidate of buttons) {
          if (await candidate.isDisplayed().catch(() => false)) visible.push(candidate);
        }
        // The button can vanish because the order went through; the caller waits for that.
        if (visible.length === 0) return;
        const button = visible[0];
        await this.driver.executeScript('arguments[0].scrollIntoView({block: "center"});', button);
        try {
          await button.click();
        } catch (error) {
          if ((error as Error).name === 'StaleElementReferenceError') throw error;
          await this.logMessage('INFO', 'Clicking submit through JavaScript past an overlay');
          await this.driver.executeScript('arguments[0].click();', button);
        }
        return;
      } catch (error) {
        if ((error as Error).name !== 'StaleElementReferenceError' || attempt === 3) throw error;
        await this.logMessage('INFO', `Submit button re-rendered; finding it again (${attempt})`);
      }
    }
  }
}
