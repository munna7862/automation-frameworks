import { randomUUID } from 'node:crypto';
import { expect } from 'chai';
import { DriverFactory } from '@core/driver.factory';
import { envConfig } from '@config/env.config';
import { CartPage } from '@pages/CartPage';
import { CatalogPage } from '@pages/CatalogPage';
import { RegisterPage } from '@pages/RegisterPage';

describe('BuggyBooks Selenium cart totals', function () {
  this.timeout(90000);

  it('TC-SEL-009 PAR-07: Cart changes update count and total @smoke @cart', async function () {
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
      await registerPage.register('Synthetic Cart Totals User', username, 'SyntheticTest9!');
      await catalogPage.waitForCatalogLoaded();

      await catalogPage.searchBooks('Mockingbird');
      await catalogPage.waitForBooksCount(1);
      const firstTitle = await catalogPage.getFirstBookTitle();
      await catalogPage.addSearchResultToCart();
      await cartPage.openCart();
      expect(await cartPage.getItemTitles()).to.deep.equal([firstTitle]);
      const firstTotal = await cartPage.getCartTotalAmount();
      expect(firstTotal).to.be.greaterThan(0);

      await catalogPage.navigateToCatalog();
      await catalogPage.searchBooks('Gatsby');
      await catalogPage.waitForBooksCount(1);
      const secondTitle = await catalogPage.getFirstBookTitle();
      expect(secondTitle).not.to.equal(firstTitle);
      await catalogPage.addSearchResultToCart();
      await cartPage.openCart();
      const pairTitles = await cartPage.getItemTitles();
      expect(pairTitles).to.have.members([firstTitle, secondTitle]);
      const pairTotal = await cartPage.getCartTotalAmount();
      expect(pairTotal).to.be.greaterThan(firstTotal);

      await cartPage.removeFirstCartItem();
      expect(await cartPage.getItemTitles()).to.deep.equal([pairTitles[1]]);
      const finalTotal = await cartPage.getCartTotalAmount();
      expect(finalTotal).to.be.greaterThan(0);
      expect(finalTotal).to.be.lessThan(pairTotal);
    } finally {
      await driver.quit();
    }
  });
});
