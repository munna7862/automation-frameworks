import axios from 'axios';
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

  // BuggyBooks has no order history screen (Dec 22: not on the profile, and /orders,
  // /order-history, /profile/orders and /account all fall back to the catalog shell). So PAR-10
  // checks the history where the app keeps it, GET /api/orders for the signed-in user, and the UI
  // part proves the seeded account signs in and owns the profile.
  it('TC-SEL-013 PAR-10: A seeded order appears in the user order history @regression @profile', async () => {
    const seeder = newSeeder();
    const { user } = await seeder.createUser();
    const session = await seeder.login(user);
    await seeder.addToCart(session, '1');
    const { response } = await seeder.placeOrder(session);
    expect(response.status, JSON.stringify(response.data)).to.equal(200);
    const orderId = String(response.data?.orderId ?? '');
    expect(orderId).to.not.equal('');

    const history = await axios.get(`${envConfig.apiBaseUrl}/api/orders`, {
      headers: session.headers,
      timeout: 10000
    });
    expect(history.status).to.equal(200);
    expect(JSON.stringify(history.data)).to.contain(orderId);

    driver = await DriverFactory.getDriver();
    const loginPage = new LoginPage(driver);
    await loginPage.navigateToLoginPage();
    await loginPage.login(user.username, user.password);
    await new CatalogPage(driver).waitForCatalogLoaded();
    const profilePage = new ProfilePage(driver);
    await profilePage.open();
    expect(await profilePage.waitForText(user.username)).to.contain(user.username);
  });
});
