import { existsSync, statSync } from 'node:fs';
import path from 'node:path';
import lock from '../../buggybooks-android.lock.json' with { type: 'json' };
import { addAttachment } from '@wdio/allure-reporter';

const apkPath = process.env.BUGGYBOOKS_APK_PATH;
const serial = process.env.ANDROID_SERIAL;
if (
  !apkPath ||
  !path.isAbsolute(apkPath) ||
  !apkPath.endsWith('.apk') ||
  !existsSync(apkPath) ||
  !statSync(apkPath).isFile()
) {
  throw new Error('BUGGYBOOKS_APK_PATH must be an absolute path to the pinned test APK');
}
if (!serial || !/^emulator-\d+$/.test(serial)) {
  throw new Error('ANDROID_SERIAL must identify exactly one Android emulator');
}
if (process.env.API_BASE_URL !== 'http://127.0.0.1:4000') {
  throw new Error('Android baseline requires the disposable loopback BuggyBooks API');
}

// Do not spread the legacy shared config: it defaults to staging and relaxed security.
export const config: WebdriverIO.Config = {
  runner: 'local',
  specs: [path.join(process.cwd(), 'src/baseline/android-baseline.spec.ts')],
  maxInstances: 1,
  hostname: '127.0.0.1',
  port: 4723,
  path: '/',
  logLevel: 'warn',
  bail: 0,
  specFileRetries: 0,
  waitforTimeout: 20000,
  connectionRetryTimeout: 120000,
  connectionRetryCount: 1,
  capabilities: [
    {
      platformName: 'Android',
      'appium:automationName': 'UiAutomator2',
      'appium:deviceName': serial,
      'appium:udid': serial,
      'appium:platformVersion': '14',
      'appium:app': apkPath,
      'appium:appPackage': lock.appId,
      'appium:appActivity': '.MainActivity',
      'appium:noReset': false,
      'appium:enforceAppInstall': true,
      'appium:fullReset': false,
      'appium:autoGrantPermissions': true,
      'appium:newCommandTimeout': 120,
      'appium:uiautomator2ServerInstallTimeout': 60000,
      'appium:uiautomator2ServerLaunchTimeout': 60000
    }
  ],
  services: [
    [
      'appium',
      {
        command: 'appium',
        logPath: './logs/android-baseline',
        args: {
          address: '127.0.0.1',
          port: 4723,
          basePath: '/'
        }
      }
    ]
  ],
  framework: 'mocha',
  mochaOpts: { ui: 'bdd', timeout: 180000, retries: 0 },
  reporters: [
    'spec',
    [
      'allure',
      {
        outputDir: 'allure-results/android-baseline',
        disableWebdriverStepsReporting: true,
        disableWebdriverScreenshotsReporting: false
      }
    ]
  ],
  afterTest: async (_test, _context, { passed }) => {
    if (!passed) {
      try {
        await addAttachment(
          'Failure screenshot',
          Buffer.from(await driver.takeScreenshot(), 'base64'),
          'image/png'
        );
      } catch {
        // Keep the original test result if the session was already terminated.
      }
    }
  }
};
