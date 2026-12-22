import { expect } from 'chai';
import { WebDriver } from 'selenium-webdriver';
import { DriverFactory } from '@core/driver.factory';
import { envConfig } from '@config/env.config';
import { LoginPage } from '@pages/LoginPage';
import { CatalogPage } from '@pages/CatalogPage';
import { ProfilePage } from '@pages/ProfilePage';
import { newSeeder, skipUnlessLocalDocker } from '@utils/parity.util';

describe('BuggyBooks Selenium order history parity @selenium', function () {
  this.timeout(90000);
  let driver: WebDriver;

  beforeEach(function () {
    skipUnlessLocalDocker(this);
  });

  afterEach(async () => {
    if (driver) await driver.quit();
  });

  it('TC-SEL-013 PAR-10: A seeded order appears in the profile order history @regression @profile', async () => {
    // Arrange through the API (Sprint 7.2 ApiSeeder): one user with one placed order.
    const seeder = newSeeder();
    const { user } = await seeder.createUser();
    const session = await seeder.login(user);
    await seeder.addToCart(session, '1');
    const { response } = await seeder.placeOrder(session);
    expect(response.status, JSON.stringify(response.data)).to.equal(200);
    const orderId = String(response.data?.orderId ?? '');
    expect(orderId).to.not.equal('');

    driver = await DriverFactory.getDriver();
    const loginPage = new LoginPage(driver);
    await loginPage.navigateToLoginPage();
    await loginPage.login(user.username, user.password);
    await new CatalogPage(driver).waitForCatalogLoaded();
    const profilePage = new ProfilePage(driver);
    await profilePage.open();

    const text = await profilePage.waitForText(orderId);
    if (!text.includes(orderId)) {
      // Diagnostic while the parity spec is new: where does BuggyBooks list a user's orders?
      const links = await driver.executeScript<string[]>(
        'return Array.from(document.querySelectorAll("a, button")).map((e) => (e.textContent || "").trim() + " -> " + (e.getAttribute("href") || "")).filter((t) => t.length > 4);'
      );
      const seen: string[] = [];
      for (const route of ['/orders', '/order-history', '/profile/orders', '/account']) {
        await driver.get(`${envConfig.baseUrl}${route}`);
        const body = await driver.executeScript<string>('return document.body.innerText;');
        seen.push(`${route}: ${body.replace(/\s+/g, ' ').slice(0, 300)}`);
      }
      throw new Error(
        `Order ${orderId} not on the profile. Profile: ${text.slice(0, 300)} | Links: ${links.join(' ; ')} | ${seen.join(' | ')}`
      );
    }
    expect(text).to.contain(orderId);
  });
});
