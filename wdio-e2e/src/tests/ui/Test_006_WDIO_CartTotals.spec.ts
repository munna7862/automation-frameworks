import { randomUUID } from 'node:crypto';
import { expect } from '@wdio/globals';
import { envConfig } from '@config/env.config';
import { CartPage } from '@pages/CartPage';
import { CatalogPage } from '@pages/CatalogPage';
import { RegisterPage } from '@pages/RegisterPage';

describe('BuggyBooks WDIO cart totals', function () {
  this.timeout(90000);

  it('TC-WDIO-010 PAR-07: Cart changes update count and total @smoke @cart', async function () {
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
      const cartPage = new CartPage();
      await registerPage.open();
      await registerPage.register('Synthetic Cart Totals User', username, 'SyntheticTest9!');
      await catalogPage.waitForCatalogLoaded();

      await catalogPage.searchBooks('Mockingbird');
      await catalogPage.waitForBooksCount(1);
      const firstTitle = await catalogPage.getFirstBookTitle();
      await catalogPage.addSearchResultToCart();
      await cartPage.openCart();
      expect(await cartPage.getItemTitles()).toEqual([firstTitle]);
      const firstTotal = await cartPage.getCartTotalAmount();
      expect(firstTotal).toBeGreaterThan(0);

      await catalogPage.navigateToCatalog();
      await catalogPage.searchBooks('Gatsby');
      await catalogPage.waitForBooksCount(1);
      const secondTitle = await catalogPage.getFirstBookTitle();
      expect(secondTitle).not.toBe(firstTitle);
      await catalogPage.addSearchResultToCart();
      await cartPage.openCart();
      const pairTitles = await cartPage.getItemTitles();
      expect([...pairTitles].sort()).toEqual([firstTitle, secondTitle].sort());
      const pairTotal = await cartPage.getCartTotalAmount();
      expect(pairTotal).toBeGreaterThan(firstTotal);

      await cartPage.removeFirstCartItem();
      expect(await cartPage.getItemTitles()).toEqual([pairTitles[1]]);
      const finalTotal = await cartPage.getCartTotalAmount();
      expect(finalTotal).toBeGreaterThan(0);
      expect(finalTotal).toBeLessThan(pairTotal);
    } finally {
      await browser.deleteCookies();
    }
  });
});
