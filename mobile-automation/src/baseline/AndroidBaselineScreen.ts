import lock from '../../buggybooks-android.lock.json' with { type: 'json' };
import { BaseMobileScreen } from '../core/BaseMobileScreen.js';

const ids = lock.testIds;

// React Native testID is Android resource-id, not content-desc/accessibility ID.
// Only the immutable source-contract identifiers are passed here.
const byId = (id: string) => `android=new UiSelector().resourceId("${id}")`;

export class AndroidBaselineScreen extends BaseMobileScreen {
  constructor() {
    super('Android baseline');
  }

  async relaunch(clearData: boolean): Promise<void> {
    await this.step(`Relaunch app (clearData=${clearData})`, async () => {
      await driver.terminateApp(lock.appId);
      // queryAppState: 1 = installed but not running; 4 = foreground.
      await driver.waitUntil(async () => (await driver.queryAppState(lock.appId)) === 1, {
        timeout: 10000,
        timeoutMsg: 'Expected app process to be stopped before relaunch'
      });
      if (clearData) {
        await driver.execute('mobile: clearApp', { appId: lock.appId });
      }
      await driver.activateApp(lock.appId);
      await driver.waitUntil(async () => (await driver.queryAppState(lock.appId)) === 4, {
        timeout: 15000,
        timeoutMsg: 'Expected app to return to foreground'
      });
    });
  }

  async waitForLogin(): Promise<void> {
    await this.waitForElement(byId(ids.login.screen));
    await this.waitForElement(byId(ids.login.username));
  }

  private async enter(id: string, value: string): Promise<void> {
    await this.step(`Enter input ${id}`, async () => {
      const element = await this.waitForElement(byId(id));
      await element.click();
      await element.clearValue();
      await element.setValue(value);
      if (await driver.isKeyboardShown()) {
        try {
          await driver.hideKeyboard();
        } catch {
          if (await driver.isKeyboardShown()) await driver.back();
        }
      }
    });
  }

  async login(password: string): Promise<void> {
    await this.enter(ids.login.username, lock.user.username);
    await this.enter(ids.login.password, password);
    await this.clickElement(byId(ids.login.submit));
  }

  async getLoginError(): Promise<string> {
    return this.getText(byId(ids.login.error));
  }

  async waitForSignedIn(): Promise<void> {
    await this.waitForElement(byId(ids.catalog.screen));
    await this.waitForElement(byId(ids.catalog.welcome));
  }

  async getWelcome(): Promise<string> {
    return this.getText(byId(ids.catalog.welcome));
  }

  async assertCatalogHidden(): Promise<void> {
    await this.waitForElementDisappear(byId(ids.catalog.screen));
  }

  async searchSeededBook(): Promise<void> {
    await this.enter(ids.catalog.search, lock.book.query);
    // A seed may already appear in the initial catalog. Wait for the new search's
    // exact count before selecting it, rather than passing on a stale list.
    const count = this.getElement(byId(ids.catalog.bookCount));
    await driver.waitUntil(async () => (await count.getText()) === '1 book in the catalog', {
      timeout: 20000,
      timeoutMsg: 'Expected exactly one book after the search'
    });
    await this.clickElement(byId(ids.bookRow));
    await this.waitForElement(byId(ids.bookDetail.screen));
  }

  async getBookTitle(): Promise<string> {
    return this.getText(byId(ids.bookDetail.title));
  }

  async logout(): Promise<void> {
    await this.clickElement(byId(ids.catalog.logout));
  }
}
