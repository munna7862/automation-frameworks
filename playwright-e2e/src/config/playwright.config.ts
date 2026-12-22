import { defineConfig, devices } from '@playwright/test';
import { envConfig } from './env.config';
import * as path from 'path';
import * as fs from 'fs';

const rootDir = path.resolve(__dirname, '../../..');
const backendDir = path.resolve(rootDir, 'backend');
const frontendDir = path.resolve(rootDir, 'frontend');
const authFile = path.resolve(__dirname, '../../.auth/user.json');

const hasLocalServices = fs.existsSync(backendDir) && fs.existsSync(frontendDir);

export default defineConfig({
  globalSetup: path.resolve(__dirname, 'global-setup.ts'),
  globalTeardown: path.resolve(__dirname, 'global-teardown.ts'),
  testDir: path.resolve(__dirname, '../tests'),
  testMatch: ['**/*.spec.ts', '**/*.setup.ts'],
  fullyParallel: true,
  timeout: 30 * 1000,
  retries: 1,
  workers: process.env.CI ? 4 : undefined,
  grepInvert: process.env.RUN_QUARANTINE ? undefined : /@quarantine/,
  // No platform suffix: baselines are generated only on Linux (CI or `npm run visual:update`,
  // which runs inside the official Playwright image) and Test_010 skips elsewhere.
  snapshotPathTemplate: '{testDir}/{testFileDir}/{testFileName}-snapshots/{arg}{-projectName}{ext}',
  expect: {
    timeout: 10 * 1000,
    toHaveScreenshot: {
      maxDiffPixelRatio: 0.05,
      animations: 'disabled'
    }
  },

  reporter: [
    ['list'],
    ...(process.env.TESTPULSE_API_URL &&
    process.env.TESTPULSE_API_KEY &&
    process.env.TESTPULSE_DISABLED !== '1'
      ? [
          ['@testpulse/reporter/playwright', { repositoryRoot: rootDir, redactSecrets: true }] as [
            string,
            Record<string, unknown>
          ]
        ]
      : []),
    ...(process.env.CI
      ? [['blob', { outputDir: path.resolve(__dirname, '../../blob-report') }] as [string, any]]
      : [['html', { open: 'never' }] as [string, any]]),
    [
      'json',
      {
        outputFile: process.env.PLAYWRIGHT_JSON_OUTPUT_NAME
          ? path.resolve(__dirname, '../..', process.env.PLAYWRIGHT_JSON_OUTPUT_NAME)
          : path.resolve(__dirname, '../../test-results/results.json')
      }
    ],
    [
      'allure-playwright',
      {
        resultsDir: path.resolve(__dirname, '../../allure-results'),
        suiteTitle: 'Automation Test Suite',
        detail: false,
        environmentInfo: {
          Framework: 'Playwright',
          Environment: envConfig.env || 'STAGING',
          Suite: envConfig.SUITENAME || 'Default',
          Browser: 'Google Chrome (channel: chrome)',
          BaseURL: envConfig.baseUrl,
          OS: `${process.platform} (${process.arch})`,
          NodeVersion: process.version
        }
      }
    ],
    [
      'monocart-reporter',
      {
        name: 'BuggyBooks Automation Test Report',
        outputFile: process.env.MONOCART_REPORT_PATH
          ? path.resolve(__dirname, '../..', process.env.MONOCART_REPORT_PATH)
          : path.resolve(__dirname, '../../reports/monocart-report/index.html'),
        tags: {
          smoke: { style: { background: '#28a745', color: '#fff' }, description: 'Smoke Tests' },
          regression: {
            style: { background: '#17a2b8', color: '#fff' },
            description: 'Regression Tests'
          },
          chaos: {
            style: { background: '#dc3545', color: '#fff' },
            description: 'Chaos Resilience Tests'
          },
          visual: {
            style: { background: '#6f42c1', color: '#fff' },
            description: 'Visual Regression Tests'
          },
          a11y: {
            style: { background: '#ffc107', color: '#000' },
            description: 'Accessibility Scans'
          },
          security: {
            style: { background: '#d63384', color: '#fff' },
            description: 'AppSec & DAST Security Tests'
          },
          'perf-ui': {
            style: { background: '#fd7e14', color: '#fff' },
            description: 'Core Web Vitals Budgets'
          },
          responsive: {
            style: { background: '#20c997', color: '#fff' },
            description: 'Chrome Viewport Layouts'
          },
          quarantine: {
            style: { background: '#6c757d', color: '#fff' },
            description: 'Quarantined Tests'
          }
        }
      }
    ]
  ],

  webServer:
    hasLocalServices &&
    (envConfig.baseUrl.includes('127.0.0.1') || envConfig.baseUrl.includes('localhost'))
      ? [
          {
            command: 'node dist/server.js',
            cwd: backendDir,
            url: 'http://127.0.0.1:4000/api/books',
            timeout: 60 * 1000,
            reuseExistingServer: !process.env.CI,
            stdout: 'pipe',
            stderr: 'pipe',
            env: {
              PORT: '4000',
              NODE_ENV: process.env.NODE_ENV || 'development',
              JWT_SECRET: process.env.JWT_SECRET || 'ci-test-secret'
            }
          },
          {
            command: 'npx vite preview --port 5173 --host 127.0.0.1',
            cwd: frontendDir,
            url: 'http://127.0.0.1:5173',
            timeout: 60 * 1000,
            reuseExistingServer: !process.env.CI,
            stdout: 'pipe',
            stderr: 'pipe'
          }
        ]
      : undefined,

  use: {
    baseURL: envConfig.baseUrl,
    headless: envConfig.headless,
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
    trace: 'retain-on-failure'
  },

  projects: [
    {
      name: 'setup',
      testMatch: /.*auth\.setup\.ts/,
      use: {
        channel: 'chrome'
      }
    },
    {
      name: 'api',
      testDir: path.resolve(__dirname, '../tests/api'),
      testMatch: /.*\.spec\.ts/,
      use: {
        baseURL: envConfig.apiBaseUrl,
        extraHTTPHeaders: {
          Accept: 'application/json',
          'x-bypass-rate-limit': 'true'
        }
      }
    },
    {
      name: 'chrome',
      dependencies: ['setup'],
      testDir: path.resolve(__dirname, '../tests/ui'),
      testMatch: /.*\.spec\.ts/,
      use: {
        ...devices['Desktop Chrome'],
        channel: 'chrome',
        viewport: { width: 1280, height: 720 },
        launchOptions: {
          args: [
            '--disable-notifications',
            '--disable-infobars',
            '--disable-extensions',
            '--start-maximized'
          ]
        },
        storageState: authFile
      }
    }
  ],
  outputDir: '../../reports/test-artifacts'
});
