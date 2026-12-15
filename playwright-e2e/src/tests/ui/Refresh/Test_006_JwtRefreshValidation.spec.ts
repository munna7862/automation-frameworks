import { expect } from '@playwright/test';
import { test } from '../../../core/base/base.fixture';
import { envConfig } from '../../../config/env.config';
import TestData from '../../../test-data/ui/Refresh/Test_006_JwtRefreshValidation.json';

test.use({ storageState: { cookies: [], origins: [] } });

test.describe('JWT Expiration & Silent Refresh UI Suite', () => {
  test('UI_REF_01: Transparent Client Request Retry @regression', async ({
    signUpPage,
    profilePage,
    commonFunctions,
    page,
    request
  }) => {
    test.setTimeout(60000);
    const testUser = TestData.USER_PREFIX + commonFunctions.generateRandomString(5);

    try {
      await test.step('Register user and navigate to home page', async () => {
        await page.goto(envConfig.baseUrl);
        await signUpPage.clickSignUp();
        await signUpPage.registerNewUser(
          `Full ${testUser}`,
          testUser,
          TestData.PASSWORD,
          TestData.PASSWORD
        );
      });

      await test.step('Inject jwtExpirySeconds: 2 via chaos API config', async () => {
        const configRes = await request.post(`${envConfig.apiBaseUrl}/api/test/config`, {
          data: { jwtExpirySeconds: 2 }
        });
        expect(configRes.status()).toBe(200);
      });

      await test.step('Wait for access token expiration window to elapse', async () => {
        const sessionStartTime = Date.now();
        await expect
          .poll(() => Date.now() - sessionStartTime, {
            message: 'Waiting for access token expiration window to elapse',
            timeout: 5000,
            intervals: [250]
          })
          .toBeGreaterThanOrEqual(2500);
      });

      await test.step('Trigger protected UI action (open profile page)', async () => {
        await profilePage.openProfile();
      });

      await test.step('Verify action completed successfully via silent token refresh', async () => {
        const avatarSrc = await profilePage.getAvatarPreviewSrc();
        await commonFunctions.verifyCondition(
          Boolean(avatarSrc),
          'Verifying profile page opened successfully post silent token refresh'
        );

        const pageUrl = page.url();
        await commonFunctions.verifyCondition(
          pageUrl.includes('/profile'),
          'Verifying user is retained on profile page without logout'
        );
      });
    } finally {
      await test.step('Reset jwtExpirySeconds to 900', async () => {
        await request.post(`${envConfig.apiBaseUrl}/api/test/config`, {
          data: { jwtExpirySeconds: 900 }
        });
      });
    }
  });

  test('UI_REF_02: Session Expiry Redirection @smoke @regression', async ({
    signUpPage,
    profilePage,
    commonFunctions,
    page,
    context
  }) => {
    const testUser = TestData.USER_PREFIX + commonFunctions.generateRandomString(5);

    await test.step('Register user and navigate to home page', async () => {
      await page.goto(envConfig.baseUrl);
      await signUpPage.clickSignUp();
      await signUpPage.registerNewUser(
        `Full ${testUser}`,
        testUser,
        TestData.PASSWORD,
        TestData.PASSWORD
      );
    });

    await test.step('Clear all authentication cookies from browser context', async () => {
      await context.clearCookies();
    });

    await test.step('Attempt protected UI action (open profile page via navbar)', async () => {
      // With the cookies gone, a background request from the catalog can get a 401 first. The
      // app then logs the user out and redirects to /login before the click, and the Profile
      // link disappears. That redirect is the outcome under test, so accept whichever comes first.
      const redirected = page
        .waitForURL((url) => url.pathname.includes('/login'), { timeout: 15000 })
        .then(() => 'redirected' as const);
      const clicked = profilePage.clickProfileLink().then(() => 'clicked' as const);
      redirected.catch(() => undefined);
      clicked.catch(() => undefined);
      const first = await Promise.race([redirected, clicked]);
      test.info().annotations.push({
        type: 'session-expiry-path',
        description:
          first === 'clicked'
            ? 'Clicked the Profile link after the session was cleared'
            : 'App redirected to /login before the Profile link was clicked'
      });
    });

    await test.step('Verify user is redirected to /login page', async () => {
      await page.waitForURL((url) => url.pathname.includes('/login'), { timeout: 10000 });
      const currentUrl = page.url();
      await commonFunctions.verifyCondition(
        currentUrl.includes('/login'),
        'Verifying unauthenticated access redirects user to /login page'
      );
    });
  });
});
