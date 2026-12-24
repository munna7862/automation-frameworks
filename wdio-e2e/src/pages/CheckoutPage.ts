import type { ChainablePromiseElement } from 'webdriverio';
import { BasePage } from '@core/base/base.page';
import { envConfig } from '@config/env.config';

export class CheckoutPage extends BasePage {
  private static readonly DEFAULT_SHIPPING_ADDRESS = '123 Buggy Lane';
  private static readonly DEFAULT_SHIPPING_CITY = 'Stack City';
  public static readonly DEFAULT_TEST_CARD = '4532015112830366';

  // Step 1: Shipping Locators
  private get inputFirstName(): ChainablePromiseElement {
    return $('input[name="txt_f1"], input[name="firstName"]');
  }

  private get inputLastName(): ChainablePromiseElement {
    return $('input[name="txt_f2"], input[name="lastName"]');
  }

  private get inputShippingAddress(): ChainablePromiseElement {
    return $('input[name="txt_addr_12"], input[placeholder="123 Buggy Lane"]');
  }

  private get inputCity(): ChainablePromiseElement {
    return $('input[name="txt_city_34"], input[placeholder="Stack City"]');
  }

  // Step 2: Payment Locators
  private get inputCardNumber(): ChainablePromiseElement {
    return $(
      'input[name="creditCard"], input[name="txt_c99"], input[placeholder="16-digit card number"]'
    );
  }

  private get inputExpiry(): ChainablePromiseElement {
    return $('input[name="txt_exp_56"], input[placeholder="MM/YY"]');
  }

  private get inputCvv(): ChainablePromiseElement {
    return $('input[name="txt_cvv_78"], input[placeholder="3 digits"]');
  }

  // Wizard Navigation
  private get btnNextStep(): ChainablePromiseElement {
    return $('button#wizard-next-btn');
  }

  private get btnFinalSubmit(): ChainablePromiseElement {
    return $('//button[contains(normalize-space(), "Complete Payment") or @name="btn_submit_rnd"]');
  }

  private get btnBackStep(): ChainablePromiseElement {
    return $('button#wizard-back-btn');
  }

  // Shadow DOM Host Element
  private get orderSummaryHost(): ChainablePromiseElement {
    return $('order-summary-box');
  }

  // Confirmation Locators
  private get eleOrderConfirmation(): ChainablePromiseElement {
    return $('main');
  }

  // Navigation
  public async navigateToCheckout(): Promise<void> {
    await this.logMessage('INFO', `Navigating to checkout: ${envConfig.baseUrl}/checkout`);
    await browser.url(`${envConfig.baseUrl}/checkout`);
    await this.waitForVisible(this.inputFirstName);
  }

  // Step 1: Shipping Actions
  public async enterFirstName(firstName: string): Promise<void> {
    await this.clearAndSetInputValue(this.inputFirstName, firstName);
  }

  public async enterLastName(lastName: string): Promise<void> {
    await this.clearAndSetInputValue(this.inputLastName, lastName);
  }

  public async enterShippingAddress(address: string): Promise<void> {
    await this.clearAndSetInputValue(this.inputShippingAddress, address);
  }

  public async enterCity(city: string): Promise<void> {
    await this.clearAndSetInputValue(this.inputCity, city);
  }

  public async fillShippingDetails(
    firstName: string,
    lastName: string,
    address = CheckoutPage.DEFAULT_SHIPPING_ADDRESS,
    city = CheckoutPage.DEFAULT_SHIPPING_CITY
  ): Promise<void> {
    await this.logMessage('INFO', `Entering shipping details for ${firstName} ${lastName}`);
    await this.enterFirstName(firstName);
    await this.enterLastName(lastName);
    await this.enterShippingAddress(address);
    await this.enterCity(city);
    await this.clickNextStep();
    await this.inputCardNumber.waitForDisplayed({ timeout: 15000 }).catch(() => undefined);
  }

  public async isPaymentStepVisible(): Promise<boolean> {
    return await this.inputCardNumber
      .waitForDisplayed({ timeout: 15000 })
      .then(() => true)
      .catch(() => false);
  }

  // Step 2: Payment Actions
  public async enterCardNumber(cardNumber: string): Promise<void> {
    await this.clearAndSetInputValue(this.inputCardNumber, cardNumber);
  }

  public async enterExpiry(expiry: string): Promise<void> {
    await this.clearAndSetInputValue(this.inputExpiry, expiry);
  }

  public async enterCvv(cvv: string): Promise<void> {
    await this.clearAndSetInputValue(this.inputCvv, cvv);
  }

  public async fillPaymentDetails(
    cardNumber: string,
    expiry = '12/30',
    cvv = '123'
  ): Promise<void> {
    await this.logMessage('INFO', 'Entering payment details');
    await this.enterCardNumber(cardNumber);
    await this.enterExpiry(expiry);
    await this.enterCvv(cvv);
  }

  // Wizard Stepper Controls
  public async clickNextStep(): Promise<void> {
    await this.doClick(this.btnNextStep, 'Clicking Next Step button in checkout wizard');
  }

  public async clickBackStep(): Promise<void> {
    await this.doClick(this.btnBackStep, 'Clicking Back Step button in checkout wizard');
  }

  public async clickCompletePayment(): Promise<void> {
    // Dismiss any overlapping promo toasts / floating banners
    await browser.execute(() => {
      try {
        document
          .querySelectorAll('div[role="status"], .react-hot-toast, [class*="toast"]')
          .forEach((el) => el.remove());
      } catch {
        // ignore
      }
    });

    const nextBtn = $('button#wizard-next-btn');
    const submitSel = 'button.primary-x2, button.submit-action-btn, button[name="btn_submit_rnd"]';
    // After a failed payment the wizard briefly shows neither button while it re-renders, so
    // wait for one of them (or the confirmation) before choosing what to press.
    await browser
      .waitUntil(
        async () =>
          (await this.isOrderConfirmed()) ||
          (await nextBtn.isDisplayed().catch(() => false)) ||
          (await $$(submitSel)
            .filter((b) => b.isDisplayed())
            .then((visible) => visible.length > 0)),
        { timeout: 15000 }
      )
      .catch(() => undefined);
    let nextWasClicked = false;
    if (await nextBtn.isDisplayed().catch(() => false)) {
      await this.doClick(nextBtn, 'Clicking Next Step button in checkout wizard');
      nextWasClicked = true;
      // Sprint 10.3: wait for what the click leads to instead of a fixed pause.
      await browser
        .waitUntil(
          async () =>
            (await this.isOrderConfirmed()) ||
            (await this.isPaymentErrorVisible()) ||
            (await $$('button.primary-x2, button.submit-action-btn, button[name="btn_submit_rnd"]')
              .filter((b) => b.isDisplayed())
              .then((visible) => visible.length > 0)),
          { timeout: 5000 }
        )
        .catch(() => undefined);
    }

    // BuggyBooks renders Next and Submit in the same slot, so React flips the clicked button's
    // type to "submit" mid-click and the Next click itself places the order. On a fast backend
    // the success screen (with no submit button) is already showing by now.
    if (await this.isOrderConfirmed()) {
      await this.logMessage('INFO', 'Order already confirmed by the Next click');
      return;
    }
    // Same reason: when the gateway fails, the Next click already made the payment request.
    if (nextWasClicked && (await this.isPaymentErrorVisible())) {
      await this.logMessage('INFO', 'The Next click placed the payment request; it failed');
      return;
    }
    // Nightly Dec 24: after a failed payment and a retry, a Next click left the wizard with no
    // confirmation, no error and no submit button. Leave the press there (as the Playwright page
    // object does) so the caller's retry loop waits and presses again, instead of failing here.
    if (nextWasClicked && (await this.visibleSubmitButtons()).length === 0) {
      await this.logMessage(
        'WARN',
        `Next click led to no submit button yet; visible buttons: ${await this.describeVisibleButtons()}`
      );
      return;
    }

    // After a failed payment the confirm step can show two matching buttons; use the visible one.
    const submitSelector =
      'button.primary-x2, button.submit-action-btn, button[name="btn_submit_rnd"]';
    const found = await browser
      .waitUntil(async () => (await this.visibleSubmitButtons()).length > 0, { timeout: 15000 })
      .then(() => true)
      .catch(() => false);
    if (!found) {
      throw new Error(
        `No visible submit button on the confirm step; visible buttons: ${await this.describeVisibleButtons()}`
      );
    }
    const submitBtn = (await $$(submitSelector).filter((b) => b.isDisplayed()))[0];
    await submitBtn.scrollIntoView();

    try {
      await submitBtn.waitForClickable({ timeout: 5000 });
      await submitBtn.click();
    } catch {
      await this.logMessage(
        'INFO',
        'Clicking submit button via JS execute to bypass floating overlay'
      );
      await browser.execute((el) => {
        (el as HTMLElement).click();
      }, submitBtn);
    }
  }

  private async visibleSubmitButtons(): Promise<WebdriverIO.Element[]> {
    return $$('button.primary-x2, button.submit-action-btn, button[name="btn_submit_rnd"]').filter(
      (b) => b.isDisplayed()
    );
  }

  // For failure messages: the text and class of each visible button, so a log shows the step.
  private async describeVisibleButtons(): Promise<string> {
    const parts: string[] = await browser
      .execute(() =>
        Array.from(document.querySelectorAll('button'))
          .filter((b) => b.offsetParent !== null)
          .map((b) => `"${(b.textContent || '').trim().slice(0, 30)}" .${b.className || '-'}`)
      )
      .catch(() => [] as string[]);
    return parts.length ? parts.join(', ') : 'none';
  }

  public async clickFinalSubmit(): Promise<void> {
    await this.clickCompletePayment();
  }

  // Sprint 10.3: inline validation and payment-failure state, as in the Playwright page object
  public async getFieldErrors(): Promise<string[]> {
    await browser.waitUntil(async () => (await $$('.field-error-msg').length) > 0, {
      timeout: 10000,
      timeoutMsg: 'No inline validation message appeared'
    });
    return $$('.field-error-msg').map((element) => element.getText());
  }

  public async isPaymentErrorVisible(): Promise<boolean> {
    return $('.error-banner')
      .isDisplayed()
      .catch(() => false);
  }

  public async waitForPaymentError(timeoutMs = 20000): Promise<boolean> {
    return browser
      .waitUntil(async () => this.isPaymentErrorVisible(), { timeout: timeoutMs })
      .then(() => true)
      .catch(() => false);
  }

  // Shadow DOM Piercing Actions (<order-summary-box>)
  public async isOrderSummaryBoxPresent(): Promise<boolean> {
    return await this.orderSummaryHost.isDisplayed().catch(() => false);
  }

  public async getOrderSummaryTotal(): Promise<string> {
    await this.logMessage('INFO', 'Piercing Shadow DOM to extract total from <order-summary-box>');
    // React re-renders can detach the host or its shadow root between lookups (fast on the
    // local DOCKER stack), so re-query both on every attempt instead of holding a handle.
    let total = '';
    await browser.waitUntil(
      async () => {
        try {
          const shadowTotal = this.orderSummaryHost.shadow$(
            '.total-amount, .summary-total, .summary-box, p'
          );
          if (!(await shadowTotal.isDisplayed())) return false;
          total = await shadowTotal.getText();
          return total.length > 0;
        } catch {
          return false;
        }
      },
      { timeout: 15000, timeoutMsg: 'Could not read the total inside <order-summary-box>' }
    );
    await this.logMessage('INFO', `Extracted Shadow DOM summary total: ${total}`);
    return total;
  }

  public async getOrderSummarySubtotal(): Promise<string> {
    await this.logMessage(
      'INFO',
      'Piercing Shadow DOM to extract subtotal from <order-summary-box>'
    );
    await this.orderSummaryHost.waitForDisplayed({ timeout: 15000 });
    const shadowSubtotal = this.orderSummaryHost.shadow$('.subtotal, .total-amount, .summary-box');
    await shadowSubtotal.waitForDisplayed({ timeout: 15000 });
    return await shadowSubtotal.getText();
  }

  public async getOrderSummaryTax(): Promise<string> {
    await this.logMessage('INFO', 'Piercing Shadow DOM to extract tax from <order-summary-box>');
    await this.orderSummaryHost.waitForDisplayed({ timeout: 15000 });
    const shadowTax = this.orderSummaryHost.shadow$('.tax, .total-amount, .summary-box');
    await shadowTax.waitForDisplayed({ timeout: 15000 });
    return await shadowTax.getText();
  }

  // Order Placement & Confirmation
  public async placeOrder(): Promise<void> {
    await this.clickFinalSubmit();
  }

  public async isOrderConfirmed(): Promise<boolean> {
    const text = await $('main')
      .getText()
      .catch(() => '');
    return text.includes('Payment Successful') || text.includes('Thank you for your order');
  }

  public async placeOrderAndConfirm(maxAttempts: number = 3): Promise<string> {
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      if (await this.isOrderConfirmed()) {
        const text = await $('main').getText();
        return text.replace(/\s+/g, ' ').trim();
      }

      try {
        await this.clickCompletePayment();
      } catch (error) {
        // One stuck press should not end the retries; the last attempt still fails loudly.
        if (attempt === maxAttempts) throw error;
        await this.logMessage('WARN', `Payment press failed on attempt ${attempt}: ${error}`);
      }

      const confirmed = await browser
        .waitUntil(
          async () => {
            return await this.isOrderConfirmed();
          },
          {
            timeout: 20000,
            interval: 1000
          }
        )
        .catch(() => false);

      if (confirmed) {
        const text = await $('main').getText();
        return text.replace(/\s+/g, ' ').trim();
      }

      if (attempt < maxAttempts) {
        await this.logMessage(
          'WARN',
          `Order confirmation not visible after 20s on attempt ${attempt}. Retrying submit...`
        );
      }
    }

    const text = await $('main').getText();
    return text.replace(/\s+/g, ' ').trim();
  }

  public async getOrderConfirmationMessage(): Promise<string> {
    if (await this.isOrderConfirmed()) {
      const text = await $('main').getText();
      return text.replace(/\s+/g, ' ').trim();
    }
    return await this.placeOrderAndConfirm();
  }

  public async isOrderConfirmationVisible(): Promise<boolean> {
    return await this.isOrderConfirmed();
  }

  public async completePaymentSuccessfully(
    firstName: string,
    lastName: string,
    cardNumber: string,
    expectedMessage = 'Payment Successful'
  ): Promise<void> {
    await this.fillShippingDetails(firstName, lastName);
    await this.fillPaymentDetails(cardNumber);

    // If next button exists on payment step to proceed to confirmation step
    if (await this.btnNextStep.isDisplayed().catch(() => false)) {
      await this.clickNextStep();
    }

    // Submit payment
    await this.clickFinalSubmit();

    // Verify confirmation
    await browser.waitUntil(
      async () => {
        const text = await this.eleOrderConfirmation.getText().catch(() => '');
        return text.includes(expectedMessage) || text.includes('Thank you for your order');
      },
      {
        timeout: 30000,
        timeoutMsg: `Expected confirmation containing "${expectedMessage}" but timed out`
      }
    );
  }
}
