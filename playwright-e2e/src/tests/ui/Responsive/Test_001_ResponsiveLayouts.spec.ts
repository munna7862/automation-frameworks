import { test } from '../../../core/base/base.fixture';
import { envConfig } from '../../../config/env.config';
import { AppHeaderComponent } from '../../../pages/app-header.component';
import TestData from '../../../test-data/ui/Responsive/Test_001_ResponsiveLayouts.json';

// Viewport variation inside the existing chrome project (Sprint 10.2, US-AF-1024).
// No new device or browser projects: still setup, api and chrome.
test.use({ storageState: { cookies: [], origins: [] } });

for (const vp of TestData.VIEWPORTS) {
  test.describe(`Responsive layout at ${vp.label}`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } });

    test(`${vp.id}: Catalog layout at ${vp.label} @responsive @regression`, async ({
      catalogPage,
      commonFunctions,
      page
    }) => {
      const header = new AppHeaderComponent(page);

      await test.step('Open the catalog', async () => {
        await catalogPage.navigateToCatalog(envConfig.baseUrl);
        await catalogPage.waitForBookCardsVisible();
      });

      await test.step('Page does not scroll sideways', async () => {
        await commonFunctions.verifyValue(
          await header.hasHorizontalScroll(),
          false,
          `Verifying no horizontal scroll at ${vp.label}`
        );
      });

      await test.step('Primary call to action is visible', async () => {
        await commonFunctions.verifyValue(
          await catalogPage.isAddToCartVisible(TestData.BOOK_ID),
          true,
          `Verifying the first Add to Cart button is visible at ${vp.label}`
        );
      });

      await test.step(`Navigation is ${vp.collapsed ? 'collapsed' : 'expanded'}`, async () => {
        await commonFunctions.verifyValue(
          await header.isMobileMenuButtonVisible(),
          vp.collapsed,
          `Verifying the mobile menu button is ${vp.collapsed ? 'shown' : 'hidden'} at ${vp.label}`
        );
        await commonFunctions.verifyValue(
          await header.areNavLinksVisible(),
          !vp.collapsed,
          `Verifying the nav links are ${vp.collapsed ? 'hidden' : 'shown'} at ${vp.label}`
        );
      });
    });
  });
}

test.describe('Mobile navigation menu', () => {
  test.use({ viewport: { width: TestData.MOBILE.width, height: TestData.MOBILE.height } });

  test('UI-RESP-04: Mobile menu opens and shows every nav link @responsive @regression', async ({
    catalogPage,
    commonFunctions,
    page
  }) => {
    const header = new AppHeaderComponent(page);

    await test.step('Open the catalog on a phone-sized viewport', async () => {
      await catalogPage.navigateToCatalog(envConfig.baseUrl);
      await catalogPage.waitForBookCardsVisible();
    });

    await test.step('Open the mobile menu', async () => {
      await header.toggleMobileMenu();
      await header.waitForMobileMenuExpanded(true);
      await commonFunctions.verifyValue(
        await header.getMobileMenuExpanded(),
        'true',
        'Verifying the menu button reports aria-expanded="true"'
      );
    });

    for (const name of TestData.NAV_LINKS) {
      await test.step(`"${name}" link is visible`, async () => {
        await commonFunctions.verifyValue(
          await header.isNavLinkVisible(name),
          true,
          `Verifying the "${name}" link is visible in the open mobile menu`
        );
      });
    }
  });
});
