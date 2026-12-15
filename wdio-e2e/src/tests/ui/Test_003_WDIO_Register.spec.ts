import { randomUUID } from 'node:crypto';
import { expect } from '@wdio/globals';
import { envConfig } from '@config/env.config';
import { CatalogPage } from '@pages/CatalogPage';
import { RegisterPage } from '@pages/RegisterPage';

describe('BuggyBooks WDIO registration', function () {
  this.timeout(60000);

  it('TC-WDIO-007 PAR-01: Register a new user @smoke @auth', async function () {
    const loopback = ['localhost', '127.0.0.1', '[::1]'];
    if (
      envConfig.env !== 'DOCKER' ||
      ![envConfig.baseUrl, envConfig.apiBaseUrl].every((url) =>
        loopback.includes(new URL(url).hostname)
      )
    ) {
      this.skip();
    }

    const username = `parity_${randomUUID().replace(/-/g, '').slice(0, 12)}`;
    try {
      const registerPage = new RegisterPage();
      const catalogPage = new CatalogPage();
      await registerPage.open();
      await registerPage.register('Synthetic Parity User', username, 'SyntheticTest9!');
      await catalogPage.waitForCatalogLoaded();
      expect(await catalogPage.isLogoutVisible()).toBe(true);
      await catalogPage.clickLogout();
      expect(await catalogPage.isLoginVisible()).toBe(true);
    } finally {
      await browser.deleteCookies();
    }
  });
});
