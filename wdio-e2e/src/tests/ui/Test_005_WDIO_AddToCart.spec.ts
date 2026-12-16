import { randomUUID } from 'node:crypto';
import { expect } from '@wdio/globals';
import { envConfig } from '@config/env.config';
import { CartPage } from '@pages/CartPage';
import { CatalogPage } from '@pages/CatalogPage';
import { RegisterPage } from '@pages/RegisterPage';

describe('BuggyBooks WDIO cart parity', function () {
  this.timeout(60000);

  it('TC-WDIO-009 PAR-06: Add a catalog book to the cart @smoke @cart', async function () {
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
      await registerPage.register('Synthetic Cart User', username, 'SyntheticTest9!');
      await catalogPage.waitForCatalogLoaded();
      await catalogPage.searchBooks('Mockingbird');
      await catalogPage.waitForBooksCount(1);
      const title = await catalogPage.getFirstBookTitle();
      expect(title).toBe('To Kill a Mockingbird Exception');
      await catalogPage.addSearchResultToCart();
      await cartPage.openCart();
      expect(await cartPage.getCartItemsCount()).toBe(1);
      expect(await cartPage.getCartItemText()).toContain(title);
    } finally {
      await browser.deleteCookies();
    }
  });
});
