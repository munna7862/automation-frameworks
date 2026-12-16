import { randomUUID } from 'node:crypto';
import { expect } from 'chai';
import { DriverFactory } from '@core/driver.factory';
import { envConfig } from '@config/env.config';
import { CartPage } from '@pages/CartPage';
import { CatalogPage } from '@pages/CatalogPage';
import { RegisterPage } from '@pages/RegisterPage';

describe('BuggyBooks Selenium cart parity', function () {
  this.timeout(60000);

  it('TC-SEL-008 PAR-06: Add a catalog book to the cart @smoke @cart', async function () {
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
      const cartPage = new CartPage(driver);
      await registerPage.open();
      await registerPage.register('Synthetic Cart User', username, 'SyntheticTest9!');
      await catalogPage.waitForCatalogLoaded();
      await catalogPage.searchBooks('Mockingbird');
      await catalogPage.waitForBooksCount(1);
      const title = await catalogPage.getFirstBookTitle();
      expect(title).to.equal('To Kill a Mockingbird Exception');
      await catalogPage.addSearchResultToCart();
      await cartPage.openCart();
      expect(await cartPage.getItemTitles()).to.deep.equal([title]);
    } finally {
      await driver.quit();
    }
  });
});
