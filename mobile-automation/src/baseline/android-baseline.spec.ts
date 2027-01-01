import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { addTestId } from '@wdio/allure-reporter';
import lock from '../../buggybooks-android.lock.json' with { type: 'json' };
import { AndroidBaselineScreen } from './AndroidBaselineScreen.js';

describe('Android APK baseline against the pinned BuggyBooks source', () => {
  const screen = new AndroidBaselineScreen();

  before(() => {
    // A failing Mocha hook prevents the suite and the exact-result gate from
    // passing; verify installed artifact bytes before testing app behavior.
    execFileSync(process.execPath, ['scripts/check-installed-android.mjs'], { stdio: 'inherit' });
  });

  beforeEach(async () => {
    await screen.relaunch(true);
    await screen.waitForLogin();
  });

  it('AND_BASE_01: refuses invalid credentials and stays signed out', async () => {
    await addTestId('AND_BASE_01');
    await screen.login('wrong-test-only-password');
    assert.equal(await screen.getLoginError(), 'Unauthorized: Invalid credentials');
    await screen.waitForLogin();
    await screen.assertCatalogHidden();
  });

  it('AND_BASE_02: authenticates, searches one seeded book and opens its detail', async () => {
    await addTestId('AND_BASE_02');
    await screen.login(lock.user.password);
    await screen.waitForSignedIn();
    assert.equal(await screen.getWelcome(), `Signed in as ${lock.user.username}`);
    await screen.searchSeededBook();
    assert.equal(await screen.getBookTitle(), lock.book.title);
  });

  it('AND_BASE_03: restores the signed-in session after relaunch, then persists logout', async () => {
    await addTestId('AND_BASE_03');
    await screen.login(lock.user.password);
    await screen.waitForSignedIn();
    assert.equal(await screen.getWelcome(), `Signed in as ${lock.user.username}`);
    await screen.relaunch(false);
    await screen.waitForSignedIn();
    assert.equal(await screen.getWelcome(), `Signed in as ${lock.user.username}`);
    await screen.logout();
    await screen.waitForLogin();
    await screen.assertCatalogHidden();
    // Do not clear storage here. A retained session would otherwise be hidden.
    await screen.relaunch(false);
    await screen.waitForLogin();
    await screen.assertCatalogHidden();
    // A working backend can still authenticate. This rules out an offline
    // startup masquerading as a successful persisted UI logout.
    await screen.login(lock.user.password);
    await screen.waitForSignedIn();
    assert.equal(await screen.getWelcome(), `Signed in as ${lock.user.username}`);
    await screen.logout();
    await screen.waitForLogin();
  });
});
