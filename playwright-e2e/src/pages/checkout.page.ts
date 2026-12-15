import { BasePage } from '@automationframeworks/playwright-utils';
import { expect, Locator, Page } from '@playwright/test';

export class CheckoutPage extends BasePage {
  public static readonly DEFAULT_SHIPPING_ADDRESS = '123 Buggy Lane';
  public static readonly DEFAULT_SHIPPING_CITY = 'Stack City';

  // Locators
  private get checkoutSummary(): Locator {
    return this.page.getByRole('main');
  }

  private get firstNameInput(): Locator {
    return this.page.locator('input[name="txt_f1"], input[name="firstName"]');
  }

  private get lastNameInput(): Locator {
    return this.page.locator('input[name="txt_f2"], input[name="lastName"]');
  }

  private get shippingAddressInput(): Locator {
    return this.page.locator('input[name="txt_addr_12"], input[placeholder="123 Buggy Lane"]');
  }

  private get cityInput(): Locator {
    return this.page.locator('input[name="txt_city_34"], input[placeholder="Stack City"]');
  }

  private get cardNumberInput(): Locator {
    return this.page.locator(
      'input[name="creditCard"], input[name="txt_c99"], input[placeholder="16-digit card number"]'
    );
  }

  private get expiryInput(): Locator {
    return this.page.locator('input[name="txt_exp_56"], input[placeholder="MM/YY"]');
  }

  private get cvvInput(): Locator {
    return this.page.locator('input[name="txt_cvv_78"], input[placeholder="3 digits"]');
  }

  private get nextStepButton(): Locator {
    return this.page.locator('button#wizard-next-btn');
  }

  private get finalSubmitButton(): Locator {
    return this.page.getByRole('button', { name: 'Complete Payment' });
  }

  private get orderConfirmationMessage(): Locator {
    return this.page.getByRole('heading', { name: /Payment Successful/i });
  }

  private get fieldErrorMessages(): Locator {
    return this.page.locator('.field-error-msg');
  }

  private get stepIndicator1(): Locator {
    return this.page.locator('#step-indicator-1');
  }

  private get stepIndicator2(): Locator {
    return this.page.locator('#step-indicator-2');
  }

  private get stepIndicator3(): Locator {
    return this.page.locator('#step-indicator-3');
  }

  private get backStepButton(): Locator {
    return this.page.locator('button#wizard-back-btn');
  }

  private get wizardStep1Content(): Locator {
    return this.page.locator('#wizard-step-1');
  }

  private get wizardStep2Content(): Locator {
    return this.page.locator('#wizard-step-2');
  }

  constructor(page: Page) {
    super(page);
  }

  /** The `<order-summary-box>` Web Component (open Shadow DOM) shown beside the wizard. */
  public getOrderSummaryBox(): Locator {
    return this.page.locator('order-summary-box');
  }

  // Actions and Interaction Methods
  public async getOrderTotalAmountText(): Promise<string> {
    await this.logMessage('INFO', 'Getting checkout order total amount');
    await this.checkoutSummary.waitFor({ state: 'visible', timeout: 60000 });
    const text = (await this.checkoutSummary.textContent()) ?? '';
    await this.logMessage(
      'INFO',
      `Checkout summary is visible, retrieving total amount text is: ${text}`
    );
    return text;
  }

  public async waitForOrderTotalAmount(expectedTotal: string): Promise<void> {
    await this.logMessage('INFO', `Waiting for checkout order total amount: ${expectedTotal}`);
    await expect(this.checkoutSummary).toContainText(expectedTotal, { timeout: 60000 });
  }

  /** Shipping fields in tab order, for keyboard-only journeys. */
  public getShippingKeyboardTargets(): Locator[] {
    return [this.firstNameInput, this.lastNameInput, this.shippingAddressInput, this.cityInput];
  }

  /** Payment fields in tab order, for keyboard-only journeys. */
  public getPaymentKeyboardTargets(): Locator[] {
    return [this.cardNumberInput, this.expiryInput, this.cvvInput];
  }

  /** Next Step button to reach with the keyboard. */
  public getNextStepTarget(): Locator {
    return this.nextStepButton;
  }

  /** Complete Payment button to reach with the keyboard. */
  public getCompletePaymentTarget(): Locator {
    return this.finalSubmitButton;
  }

  /** True once the order confirmation is on screen. */
  public async isOrderConfirmationVisible(): Promise<boolean> {
    return await this.orderConfirmationMessage.isVisible().catch(() => false);
  }

  /** True when the intentionally flaky payment API returned its error banner. */
  public async isPaymentErrorVisible(): Promise<boolean> {
    return await this.errorBanner.isVisible().catch(() => false);
  }

  public async enterFirstName(firstName: string): Promise<void> {
    await this.doEnterText(this.firstNameInput, firstName, `Entering first name: ${firstName}`);
  }

  public async enterLastName(lastName: string): Promise<void> {
    await this.doEnterText(this.lastNameInput, lastName, `Entering last name: ${lastName}`);
  }

  public async enterShippingAddress(address: string): Promise<void> {
    await this.doEnterText(
      this.shippingAddressInput,
      address,
      `Entering shipping address: ${address}`
    );
  }

  public async enterCity(city: string): Promise<void> {
    await this.doEnterText(this.cityInput, city, `Entering city: ${city}`);
  }

  public async enterCardNumber(cardNumber: string): Promise<void> {
    await this.doEnterText(this.cardNumberInput, cardNumber, 'Entering card number');
  }

  public async enterExpiry(expiry: string): Promise<void> {
    await this.doEnterText(this.expiryInput, expiry, `Entering card expiry: ${expiry}`);
  }

  public async enterCvv(cvv: string): Promise<void> {
    await this.doEnterText(this.cvvInput, cvv, `Entering card CVV: ${cvv}`);
  }

  public async clickNextStep(): Promise<void> {
    await this.doClick(this.nextStepButton, 'Clicking on Next Step button');
    await this.cardNumberInput.waitFor({ state: 'visible', timeout: 60000 });
  }

  public async clickNextStepWithoutValidationWait(): Promise<void> {
    await this.doClick(this.nextStepButton, 'Clicking on Next Step button to trigger validation');
  }

  public async getFieldErrors(): Promise<string[]> {
    await this.fieldErrorMessages.first().waitFor({ state: 'visible', timeout: 10000 });
    return await this.fieldErrorMessages.allTextContents();
  }

  public async isStepIndicatorActive(stepNumber: 1 | 2 | 3): Promise<boolean> {
    const locator =
      stepNumber === 1
        ? this.stepIndicator1
        : stepNumber === 2
          ? this.stepIndicator2
          : this.stepIndicator3;
    await locator.waitFor({ state: 'visible', timeout: 10000 });
    const classAttr = (await locator.getAttribute('class')) ?? '';
    return classAttr.includes('step-active');
  }

  public async isShippingStepVisible(): Promise<boolean> {
    return await this.wizardStep1Content.isVisible().catch(() => false);
  }

  public async isPaymentStepVisible(): Promise<boolean> {
    return await this.wizardStep2Content.isVisible().catch(() => false);
  }

  public async clickBackStep(): Promise<void> {
    await this.doClick(this.backStepButton, 'Clicking on Back step button');
  }

  public async getFirstNameInputValue(): Promise<string> {
    return await this.firstNameInput.inputValue();
  }

  public async getCardNumberInputValue(): Promise<string> {
    return await this.cardNumberInput.inputValue();
  }

  public async getExpiryInputValue(): Promise<string> {
    return await this.expiryInput.inputValue();
  }

  public async getCvvInputValue(): Promise<string> {
    return await this.cvvInput.inputValue();
  }

  public async clickFinalSubmit(): Promise<void> {
    if (
      await this.doesElementExist(this.nextStepButton, 'Checking if Next Step button is visible')
    ) {
      await this.doClick(this.nextStepButton, 'Clicking on Next Step button on Payment page');
    } else {
      await this.doClick(
        this.finalSubmitButton,
        'Clicking on Complete Payment button on Confirm page'
      );
    }
  }

  public get errorBanner(): Locator {
    return this.page.locator('.error-banner');
  }

  public async fillShippingDetails(firstName: string, lastName: string): Promise<void> {
    await this.enterFirstName(firstName);
    await this.enterLastName(lastName);
    await this.enterShippingAddress(CheckoutPage.DEFAULT_SHIPPING_ADDRESS);
    await this.enterCity(CheckoutPage.DEFAULT_SHIPPING_CITY);
    await this.clickNextStep();
  }

  public async fillPaymentDetails(cardNumber: string): Promise<void> {
    await this.enterCardNumber(cardNumber);
    await this.enterExpiry('12/30');
    await this.enterCvv('123');
  }

  private async waitForConfirmationMessage(expectedMessage: string): Promise<void> {
    await this.logMessage(
      'INFO',
      `Waiting for confirmation message containing: ${expectedMessage}`
    );
    await expect(this.orderConfirmationMessage).toBeVisible({ timeout: 15000 });
    const cardText = ((await this.page.getByRole('main').textContent()) || '').replace(/\s+/g, ' ');
    expect(cardText).toContain('Payment Successful');
    expect(cardText).toContain('Thank you for your order');
  }

  private async submitPaymentUntilConfirmation(
    expectedMessage: string,
    maxAttempts: number,
    successMessage: string
  ): Promise<void> {
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      if (await this.orderConfirmationMessage.isVisible().catch(() => false)) {
        await this.waitForConfirmationMessage(expectedMessage);
        await this.logMessage('INFO', successMessage);
        return;
      }
      await this.clickFinalSubmit();
      try {
        await this.waitForConfirmationMessage(expectedMessage);
        await this.logMessage('INFO', successMessage);
        return;
      } catch (error: unknown) {
        if (attempt === maxAttempts) {
          throw error;
        }
        await this.logMessage(
          'WARN',
          `Payment attempt ${attempt} did not complete successfully. Retrying payment.`
        );
      }
    }
  }

  public async getOrderConfirmationMessage(): Promise<string> {
    await this.orderConfirmationMessage.waitFor({ state: 'visible', timeout: 15000 });
    const text = (await this.page.getByRole('main').textContent()) ?? '';
    return text.replace(/\s+/g, ' ').trim();
  }

  public async waitForOrderConfirmationMessage(expectedMessage: string): Promise<void> {
    await this.waitForConfirmationMessage(expectedMessage);
  }

  public async completePaymentSuccessfully(
    firstName: string,
    lastName: string,
    cardNumber: string,
    expectedMessage: string,
    maxAttempts: number = 3
  ): Promise<void> {
    await this.fillShippingDetails(firstName, lastName);
    await this.fillPaymentDetails(cardNumber);
    if (
      await this.doesElementExist(
        this.nextStepButton,
        'Checking if Next Step button is visible on Payment Step'
      )
    ) {
      await this.doClick(
        this.nextStepButton,
        'Clicking on Next Step button on Payment page to advance to Confirm step'
      );
      await this.finalSubmitButton
        .waitFor({ state: 'visible', timeout: 15000 })
        .catch(() => undefined);
    }
    await this.submitPaymentUntilConfirmation(
      expectedMessage,
      maxAttempts,
      'Payment completed successfully and order confirmation message is displayed.'
    );
  }

  public async completePaymentAfterInvalidCardRetry(
    firstName: string,
    lastName: string,
    invalidCardNumber: string,
    validCardNumber: string,
    expectedMessage: string,
    retryAttempts: number = 3
  ): Promise<void> {
    await this.fillShippingDetails(firstName, lastName);
    await this.enterCardNumber(invalidCardNumber);
    await this.enterExpiry('12/30');
    await this.enterCvv('123');
    if (
      await this.doesElementExist(this.nextStepButton, 'Checking if Next Step button is visible')
    ) {
      await this.doClick(
        this.nextStepButton,
        'Clicking on Next Step button to advance to Confirm step'
      );
      await this.finalSubmitButton
        .waitFor({ state: 'visible', timeout: 15000 })
        .catch(() => undefined);
    }
    await this.clickFinalSubmit();
    await this.logMessage('WARN', 'Invalid card entered; retrying with valid card number');
    await this.fillPaymentDetails(validCardNumber);
    if (
      await this.doesElementExist(this.nextStepButton, 'Checking if Next Step button is visible')
    ) {
      await this.doClick(
        this.nextStepButton,
        'Clicking on Next Step button to advance to Confirm step'
      );
      await this.finalSubmitButton
        .waitFor({ state: 'visible', timeout: 15000 })
        .catch(() => undefined);
    }
    await this.submitPaymentUntilConfirmation(
      expectedMessage,
      retryAttempts,
      'Payment completed successfully after correcting card number.'
    );
  }

  public async getNextStepButtonMarginLeft(): Promise<string> {
    return await this.nextStepButton.evaluate((el) => getComputedStyle(el).marginLeft);
  }

  public async waitForNextStepButton(): Promise<void> {
    await this.nextStepButton.waitFor({ state: 'visible', timeout: 30000 });
  }

  public get confirmationHeading(): Locator {
    return this.orderConfirmationMessage;
  }
}
