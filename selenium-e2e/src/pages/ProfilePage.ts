import { By } from 'selenium-webdriver';
import { BasePage } from '@core/base/base.page';

/** Sprint 10.3 US-AF-1031: the profile page with the account summary and order history. */
export class ProfilePage extends BasePage {
  private readonly navProfileLink = By.css('#nav-profile-link');
  private readonly heading = By.xpath(
    '//*[self::h1 or self::h2 or self::h3][normalize-space()="User Profile"]'
  );
  private readonly main = By.css('main');

  public async open(): Promise<void> {
    await this.ensureNavElementVisible();
    await this.doClick(this.navProfileLink, 'Opening the profile page');
    await this.waitForVisible(this.heading, 15000);
  }

  /** Whole profile text, whitespace collapsed, once it mentions `expected`. */
  public async waitForText(expected: string, timeoutMs = 15000): Promise<string> {
    let text = '';
    try {
      await this.driver.wait(async () => {
        text = (await (await this.driver.findElement(this.main)).getText()).replace(/\s+/g, ' ');
        return text.includes(expected);
      }, timeoutMs);
    } catch {
      // Return what the page shows, so the assertion message says what was there.
    }
    return text;
  }
}
