import { randomUUID } from 'node:crypto';
import { expect } from 'chai';
import { DriverFactory } from '@core/driver.factory';
import { envConfig } from '@config/env.config';
import { CatalogPage } from '@pages/CatalogPage';
import { RegisterPage } from '@pages/RegisterPage';

describe('BuggyBooks Selenium registration', function () {
  this.timeout(60000);

  it('TC-SEL-006 PAR-01: Register a new user @smoke @auth', async function () {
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
    const driver = await DriverFactory.getDriver();
    try {
      const registerPage = new RegisterPage(driver);
      const catalogPage = new CatalogPage(driver);
      await registerPage.open();
      await registerPage.register('Synthetic Parity User', username, 'SyntheticTest9!');
      await catalogPage.waitForCatalogLoaded();
      expect(await catalogPage.isLogoutVisible()).to.be.true;
      await catalogPage.clickLogout();
      expect(await catalogPage.isLoginVisible()).to.be.true;
    } finally {
      await driver.quit();
    }
  });
});
