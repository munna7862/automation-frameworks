import { envConfig } from '@config/env.config';
import { LoginPage } from '@pages/LoginPage';

describe('Anonymous WDIO navigation', function () {
  this.timeout(60000);

  it('TC-WDIO-008 PAR-03: Anonymous routes redirect to Login @smoke @auth', async function () {
    const base = new URL(envConfig.baseUrl);
    const loopback = ['localhost', '127.0.0.1', '[::1]'];
    if (envConfig.env !== 'DOCKER' || !loopback.includes(base.hostname)) {
      this.skip();
    }

    const routes = ['/checkout', '/profile', '/cart'];
    const loginPage = new LoginPage();
    for (const route of routes) {
      await browser.url(new URL(route, base).href);
      await browser.waitUntil(
        async () => {
          const url = new URL(await browser.getUrl());
          return (
            url.origin === base.origin &&
            url.pathname === '/login' &&
            (await loginPage.isLoginPageLoaded())
          );
        },
        { timeout: 10000, timeoutMsg: `Expected ${route} to show the Login form on /login` }
      );
    }
  });
});
