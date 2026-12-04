import { defineConfig, devices } from '@playwright/test';
import { backendOrigin, frontendOrigin, isolatedRun } from './tests/e2e/environment';

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 45_000,
  expect: { timeout: 8_000 },
  workers: 1,
  retries: 0,
  reporter: 'line',
  preserveOutput: isolatedRun ? 'never' : 'failures-only',
  use: {
    ...devices['Desktop Chrome'],
    baseURL: frontendOrigin,
    timezoneId: 'America/Mexico_City',
    serviceWorkers: 'block',
    trace: 'off',
    screenshot: 'off',
    video: 'off',
  },
  projects: [
    { name: 'mock', testMatch: '**/*.mock.spec.ts' },
    ...(isolatedRun ? [{ name: 'real', testMatch: '**/*.real.spec.ts' }] : []),
  ],
  webServer: {
    command: 'npm run dev -- --host 127.0.0.1 --port 5173 --strictPort',
    url: frontendOrigin,
    reuseExistingServer: false,
    env: { E2E_BACKEND_ORIGIN: backendOrigin },
  },
});
