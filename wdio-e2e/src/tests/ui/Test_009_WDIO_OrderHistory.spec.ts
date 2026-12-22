import { expect } from '@wdio/globals';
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

  it('TC-WDIO-014 PAR-10: A seeded order appears in the profile order history @regression @profile', async () => {
    // Arrange through the API (Sprint 7.2 ApiSeeder): one user with one placed order.
    const seeder = newSeeder();
    const { user } = await seeder.createUser();
    const session = await seeder.login(user);
    await seeder.addToCart(session, '1');
    const { response } = await seeder.placeOrder(session);
    expect(response.status).toBe(200);
    const orderId = String(response.data?.orderId ?? '');
    expect(orderId).not.toBe('');

    const loginPage = new LoginPage();
    await loginPage.navigateToLoginPage();
    await loginPage.login(user.username, user.password);
    await new CatalogPage().waitForCatalogLoaded();
    const profilePage = new ProfilePage();
    await profilePage.open();

    const text = await profilePage.waitForText(orderId);
    expect(text).toContain(orderId);
  });
});
