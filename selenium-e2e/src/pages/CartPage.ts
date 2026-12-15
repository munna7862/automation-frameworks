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
}
