import { defineConfig, devices } from '@playwright/test';

const TEST_URL = process.env.TEST_URL?.trim() || 'http://127.0.0.1:4179';
const IS_EXTERNAL_URL = Boolean(process.env.TEST_URL?.trim());

const CHROMIUM_FAKE_MEDIA_ARGS = [
  '--use-fake-ui-for-media-stream',
  '--use-fake-device-for-media-stream',
];

export default defineConfig({
  testDir: './tests',
  testMatch: /.*\.spec\.ts/,
  timeout: 45_000,
  expect: {
    timeout: 10_000,
  },
  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 2 : 3,
  reporter: [
    ['list'],
    ['html', { outputFolder: 'playwright-report', open: 'never' }],
    ['json', { outputFile: 'playwright-report/results.json' }],
  ],
  use: {
    baseURL: TEST_URL,
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
    video: 'off',
    serviceWorkers: 'block',
    permissions: ['microphone', 'clipboard-read', 'clipboard-write'],
  },
  projects: [
    {
      name: 'mobile-se-chromium',
      use: {
        ...devices['Pixel 5'],
        browserName: 'chromium',
        viewport: { width: 375, height: 667 },
        hasTouch: true,
        isMobile: true,
        launchOptions: {
          args: CHROMIUM_FAKE_MEDIA_ARGS,
        },
      },
    },
    {
      name: 'mobile-iphone13-webkit',
      use: {
        ...devices['iPhone 13'],
        browserName: 'webkit',
        // WebKit does not support Chromium clipboard/microphone grant strings in context permissions
        permissions: [],
      },
    },
    {
      name: 'mobile-standard-chromium',
      use: {
        ...devices['Pixel 7'],
        browserName: 'chromium',
        viewport: { width: 390, height: 844 },
        hasTouch: true,
        isMobile: true,
        launchOptions: {
          args: CHROMIUM_FAKE_MEDIA_ARGS,
        },
      },
    },
    {
      name: 'tablet-chromium',
      use: {
        browserName: 'chromium',
        viewport: { width: 768, height: 1024 },
        hasTouch: true,
        launchOptions: {
          args: CHROMIUM_FAKE_MEDIA_ARGS,
        },
      },
    },
    {
      name: 'desktop-chromium',
      use: {
        ...devices['Desktop Chrome'],
        browserName: 'chromium',
        viewport: { width: 1280, height: 720 },
        launchOptions: {
          args: CHROMIUM_FAKE_MEDIA_ARGS,
        },
      },
    },
  ],
  ...(IS_EXTERNAL_URL
    ? {}
    : {
        webServer: {
          command: 'node ./node_modules/vite/bin/vite.js preview --port 4179 --host 127.0.0.1 --strictPort',
          url: 'http://127.0.0.1:4179',
          reuseExistingServer: !process.env.CI,
          timeout: 60_000,
        },
      }),
});
