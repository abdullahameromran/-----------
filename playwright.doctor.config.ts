import { defineConfig } from '@playwright/test';
import path from 'node:path';

const directory = process.env.CLINIC_TEST_DATA_DIR ||= path.resolve('test-data', `doctor-${Date.now()}`);

export default defineConfig({
  testDir: './tests/doctor',
  globalSetup: './tests/doctor/setup.ts',
  workers: 1,
  timeout: 60000,
  expect: { timeout: 10000 },
  use: { baseURL: 'http://127.0.0.1:3101', headless: true, launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH } },
  webServer: { command: 'npm run start -- --port 3101', url: 'http://127.0.0.1:3101', reuseExistingServer: false, timeout: 60000,
    env: { CLINIC_DATA_DIR: directory } },
});
