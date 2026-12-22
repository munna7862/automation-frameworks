import type { ChainablePromiseElement } from 'webdriverio';
import { BasePage } from '@core/base/base.page';

/** Sprint 10.3 US-AF-1032: the profile page with the account summary and order history. */
export class ProfilePage extends BasePage {
  private get navProfileLink(): ChainablePromiseElement {
    return $('#nav-profile-link');
  }

  private get heading(): ChainablePromiseElement {
    return $('//*[self::h1 or self::h2 or self::h3][normalize-space()="User Profile"]');
  }

  public async open(): Promise<void> {
    await this.ensureNavElementVisible();
    await this.doClick(this.navProfileLink, 'Opening the profile page');
    await this.waitForVisible(this.heading, 15000);
  }

  /** Whole profile text, whitespace collapsed, once it mentions `expected`. */
  public async waitForText(expected: string, timeoutMs = 15000): Promise<string> {
    let text = '';
    await browser
      .waitUntil(
        async () => {
          const raw = await $('main')
            .getText()
            .catch(() => '');
          text = raw.replace(/\s+/g, ' ');
          return text.includes(expected);
        },
        { timeout: timeoutMs }
      )
      .catch(() => undefined);
    return text;
  }
}
