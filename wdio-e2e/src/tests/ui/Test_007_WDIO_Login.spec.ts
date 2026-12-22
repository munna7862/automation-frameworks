import { expect } from '@wdio/globals';
import { CatalogPage } from '@pages/CatalogPage';
import { clearBrowserState, seedAndLogin, skipUnlessLocalDocker } from '@utils/parity.util';

describe('BuggyBooks WDIO login parity @wdio', function () {
  this.timeout(60000);

  beforeEach(function () {
    skipUnlessLocalDocker(this);
  });

  afterEach(async () => {
    await clearBrowserState();
  });

  it('TC-WDIO-012 PAR-02: Login with an existing user @smoke @auth', async () => {
    await seedAndLogin();
    const catalogPage = new CatalogPage();
    expect(await catalogPage.isLogoutVisible(10000)).toBe(true);
    expect(await catalogPage.getBooksCount()).toBeGreaterThan(0);
  });
});
