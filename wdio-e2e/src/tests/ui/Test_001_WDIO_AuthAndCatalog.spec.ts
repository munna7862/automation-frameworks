import { expect } from '@wdio/globals';
import { LoginPage } from '@pages/LoginPage';
import { CatalogPage } from '@pages/CatalogPage';
import { BookDetailPage } from '@pages/BookDetailPage';
import { getLoginCredentials } from '@config/env.config';

describe('BuggyBooks WDIO Auth & Catalog — TC-WDIO-001 & TC-WDIO-002 @smoke @auth @catalog @wdio', function () {
  this.timeout(60000);
  let loginPage: LoginPage;
  let catalogPage: CatalogPage;

  beforeEach(async () => {
    loginPage = new LoginPage();
    catalogPage = new CatalogPage();
  });

  afterEach(async () => {
    try {
      await browser.execute(() => {
        try {
          localStorage.clear();
          sessionStorage.clear();
        } catch {
          // ignore
        }
      });
    } catch {
      // ignore
    }
    await browser.deleteCookies();
  });

  it('TC-WDIO-001.1 PAR-11: Logout remains signed out after reload', async () => {
    await loginPage.navigateToLoginPage();
    const { userName, password } = getLoginCredentials();

    await loginPage.login(userName, password);

    // After login, BuggyBooks lands on catalog with Logout button visible
    await catalogPage.waitForCatalogLoaded();
    const isLogoutVisible = await catalogPage.isLogoutVisible(15000);
    expect(isLogoutVisible).toBe(true);

    // Logout
    await catalogPage.clickLogout();
    const isLoginVisible = await catalogPage.isLoginVisible(15000);
    expect(isLoginVisible).toBe(true);

    // Rebuild the page from persisted browser state, not the current UI state.
    await browser.refresh();
    expect(await catalogPage.isLoginVisible()).toBe(true);
  });

  it('TC-WDIO-001.2: Login Validation Error with Invalid Password', async () => {
    await loginPage.navigateToLoginPage();
    const { userName } = getLoginCredentials();

    await loginPage.loginWithInvalidCredentials(userName, 'invalidSecretPass123!');

    const errorText = await loginPage.getErrorBannerText();
    expect(errorText).toContain('Invalid credentials');
  });

  it('TC-WDIO-011 PAR-04: Initial catalog shows titled books', async () => {
    await catalogPage.navigateToCatalog();
    expect(await catalogPage.getBooksCount()).toBeGreaterThan(0);
    const firstTitle = await catalogPage.getFirstBookTitle();
    expect(firstTitle.trim()).not.toBe('');
  });

  it('TC-WDIO-002: Catalog Search Filtering and Reset', async () => {
    await catalogPage.navigateToCatalog();
    const initialCount = await catalogPage.getBooksCount();
    expect(initialCount).toBeGreaterThan(0);

    // Search for a known book in BuggyBooks catalog
    await catalogPage.searchBooks('Mockingbird');
    const filteredCount = await catalogPage.waitForBooksCount(1);
    expect(filteredCount).toBe(1);

    const firstTitle = await catalogPage.getFirstBookTitle();
    expect(firstTitle).toContain('Mockingbird');

    // Clear search and verify catalog restores
    await catalogPage.clearSearch();
    const restoredCount = await catalogPage.waitForBooksCount(8);
    expect(restoredCount).toBe(8);
  });

  it('TC-WDIO-006 PAR-05: Search and open book detail @smoke @catalog', async () => {
    await catalogPage.navigateToCatalog();
    await catalogPage.searchBooks('Mockingbird');
    await catalogPage.waitForBooksCount(1);
    await catalogPage.openFirstBookDetail();

    const detail = new BookDetailPage();
    expect(await detail.getTitle()).toBe('To Kill a Mockingbird Exception');
    expect(await detail.getAuthor()).toBe('by Harper Lee');
    expect(await detail.getPrice()).toBe('$15.50');
    expect(await detail.getDescription()).toBe('A coming-of-age tale with unhandled exceptions.');
  });
});
