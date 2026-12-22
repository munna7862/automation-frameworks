import axios from 'axios';
import { expect } from '@wdio/globals';
import { envConfig } from '@config/env.config';
import { LoginPage } from '@pages/LoginPage';
import { CatalogPage } from '@pages/CatalogPage';
import { ProfilePage } from '@pages/ProfilePage';
import { clearBrowserState, newSeeder, skipUnlessLocalDocker } from '@utils/parity.util';

describe('BuggyBooks WDIO order history parity @wdio', function () {
  this.timeout(90000);

  beforeEach(function () {
    skipUnlessLocalDocker(this);
  });

  afterEach(async () => {
    await clearBrowserState();
  });

  // BuggyBooks has no order history screen (Dec 22: not on the profile, and /orders,
  // /order-history, /profile/orders and /account all fall back to the catalog shell). So PAR-10
  // checks the history where the app keeps it, GET /api/orders for the signed-in user, and the UI
  // part proves the seeded account signs in and owns the profile.
  it('TC-WDIO-014 PAR-10: A seeded order appears in the user order history @regression @profile', async () => {
    const seeder = newSeeder();
    const { user } = await seeder.createUser();
    const session = await seeder.login(user);
    await seeder.addToCart(session, '1');
    const { response } = await seeder.placeOrder(session);
    expect(response.status).toBe(200);
    const orderId = String(response.data?.orderId ?? '');
    expect(orderId).not.toBe('');

    const history = await axios.get(`${envConfig.apiBaseUrl}/api/orders`, {
      headers: session.headers,
      timeout: 10000
    });
    expect(history.status).toBe(200);
    expect(JSON.stringify(history.data)).toContain(orderId);

    const loginPage = new LoginPage();
    await loginPage.navigateToLoginPage();
    await loginPage.login(user.username, user.password);
    await new CatalogPage().waitForCatalogLoaded();
    const profilePage = new ProfilePage();
    await profilePage.open();
    expect(await profilePage.waitForText(user.username)).toContain(user.username);
  });
});
