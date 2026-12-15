import { DriverFactory } from '@core/driver.factory';
import { envConfig } from '@config/env.config';
import { LoginPage } from '@pages/LoginPage';

describe('Anonymous Selenium navigation', function () {
  this.timeout(60000);

  it('TC-SEL-007 PAR-03: Anonymous routes redirect to Login @smoke @auth', async function () {
    const base = new URL(envConfig.baseUrl);
    const loopback = ['localhost', '127.0.0.1', '[::1]'];
    if (envConfig.env !== 'DOCKER' || !loopback.includes(base.hostname)) {
      this.skip();
    }

    const routes = ['/checkout', '/profile', '/cart'];
    const driver = await DriverFactory.getDriver();
    const loginPage = new LoginPage(driver);
    try {
      for (const route of routes) {
        await driver.get(new URL(route, base).href);
        await driver.wait(
          async () => {
            const url = new URL(await driver.getCurrentUrl());
            return (
              url.origin === base.origin &&
              url.pathname === '/login' &&
              (await loginPage.isLoginPageLoaded())
            );
          },
          10000,
          `Expected ${route} to show the Login form on /login`
        );
      }
    } finally {
      await driver.quit();
    }
  });
});
