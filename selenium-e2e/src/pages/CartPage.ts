import { By } from 'selenium-webdriver';
import { BasePage } from '@core/base/base.page';

export class CartPage extends BasePage {
  private get cartItemTitles(): By {
    return By.css('.cart-item > span:first-child');
  }

  public async openCart(): Promise<void> {
    await this.ensureNavElementVisible();
    const linkCart = By.css('a[href="/cart"]');
    await this.waitForClickable(linkCart);
    await this.doClick(linkCart, 'Opening the cart');
  }

  public async getItemTitles(): Promise<string[]> {
    await this.waitForVisible(this.cartItemTitles);
    const titles = await this.driver.findElements(this.cartItemTitles);
    return Promise.all(titles.map((element) => element.getText()));
  }

  public async getCartTotalAmount(): Promise<number> {
    const text = await this.doGetText(By.css('.cart-total-header'), 'Reading the cart total');
    const amount = text.match(/\$(\d+\.\d{2})\s*$/);
    return amount ? Number(amount[1]) : Number.NaN;
  }

  public async removeFirstCartItem(): Promise<void> {
    const previousCount = (await this.getItemTitles()).length;
    const button = By.css('.cart-item:first-child .cart-remove-btn');
    await this.waitForClickable(button);
    await this.doClick(button, 'Removing the first cart item');
    await this.driver.wait(
      async () =>
        (await this.driver.findElements(this.cartItemTitles)).length === previousCount - 1,
      10000,
      'Expected exactly one cart item to be removed'
    );
  }

  /** Sprint 10.3: leaves the cart for the checkout wizard. */
  public async proceedToCheckout(): Promise<void> {
    const button = By.xpath(
      '//button[contains(normalize-space(), "Proceed to Checkout")] | //a[contains(normalize-space(), "Proceed to Checkout")]'
    );
    await this.waitForClickable(button);
    await this.doClick(button, 'Proceeding to checkout');
  }
}
