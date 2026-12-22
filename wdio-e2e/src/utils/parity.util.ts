import axios from 'axios';
import { ApiSeeder, createAxiosAdapter, UserData } from '@automationframeworks/test-data';
import { envConfig } from '@config/env.config';
import { LoginPage } from '@pages/LoginPage';
import { CatalogPage } from '@pages/CatalogPage';
import { CartPage } from '@pages/CartPage';

/**
 * Sprint 10.3 parity helpers. The parity specs change shared app state (users, carts, chaos
 * knobs), so they only run against the ephemeral DOCKER app on loopback, like PAR-06 and PAR-07.
 */
export function skipUnlessLocalDocker(ctx: Mocha.Context): void {
  const loopback = ['localhost', '127.0.0.1', '[::1]'];
  const local = [envConfig.baseUrl, envConfig.apiBaseUrl].every((url) =>
    loopback.includes(new URL(url).hostname)
  );
  if (envConfig.env !== 'DOCKER' || !local) {
    ctx.skip();
  }
}

export function newSeeder(): ApiSeeder {
  return new ApiSeeder(createAxiosAdapter(axios, envConfig.apiBaseUrl));
}

/** Seeds a synthetic user through the API and signs in through the UI. */
export async function seedAndLogin(): Promise<UserData> {
  const { user } = await newSeeder().createUser();
  const loginPage = new LoginPage();
  await loginPage.navigateToLoginPage();
  await loginPage.login(user.username, user.password);
  await new CatalogPage().waitForCatalogLoaded();
  return user;
}

/** Puts one known book in the cart and opens the checkout wizard. */
export async function addBookAndOpenCheckout(): Promise<string> {
  const catalogPage = new CatalogPage();
  const cartPage = new CartPage();
  await catalogPage.searchBooks('Mockingbird');
  await catalogPage.waitForBooksCount(1);
  const title = await catalogPage.getFirstBookTitle();
  await catalogPage.addSearchResultToCart();
  await cartPage.openCart();
  await cartPage.proceedToCheckout();
  return title;
}

/** Sets BuggyBooks chaos knobs for the shared (default) store the browser uses. */
export async function setChaos(config: Record<string, unknown>): Promise<void> {
  await axios.post(`${envConfig.apiBaseUrl}/api/test/config`, config, {
    headers: { 'Content-Type': 'application/json', 'x-bypass-rate-limit': 'true' },
    timeout: 10000
  });
}

/** Clears browser storage and cookies so the next test in the same session starts signed out. */
export async function clearBrowserState(): Promise<void> {
  await browser
    .execute(() => {
      localStorage.clear();
      sessionStorage.clear();
    })
    .catch(() => undefined);
  await browser.deleteCookies();
}
