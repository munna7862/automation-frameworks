import { expect } from 'chai';
import { WebDriver } from 'selenium-webdriver';
import { DriverFactory } from '@core/driver.factory';
import { CatalogPage } from '@pages/CatalogPage';
import { seedAndLogin, skipUnlessLocalDocker } from '@utils/parity.util';

describe('BuggyBooks Selenium login parity @selenium', function () {
  this.timeout(60000);
  let driver: WebDriver;

  beforeEach(function () {
    skipUnlessLocalDocker(this);
  });

  afterEach(async () => {
    if (driver) await driver.quit();
  });

  it('TC-SEL-010 PAR-02: Login with an existing user @smoke @auth', async () => {
    driver = await DriverFactory.getDriver();
    await seedAndLogin(driver);
    const catalogPage = new CatalogPage(driver);
    expect(await catalogPage.isLogoutVisible(10000)).to.equal(true);
    expect(await catalogPage.getBooksCount()).to.be.greaterThan(0);
  });
});
