import { defineConfig, devices } from '@playwright/test';
import { MAIL_OUTBOX } from './e2e/mail';

/**
 * End-to-end tests run the built API and the built web app against a real
 * PostgreSQL database (E2E_DATABASE_URL, migrations already applied).
 * Build first: `pnpm -r build`.
 */
const databaseUrl = process.env.E2E_DATABASE_URL ?? 'postgresql://vocab:vocab@localhost:5432/vocab';
const apiPort = 4100;
const webPort = 3100;

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: { baseURL: `http://localhost:${webPort}`, trace: 'retain-on-failure', timezoneId: 'UTC' },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'mobile', use: { ...devices['Pixel 7'] } },
  ],
  webServer: [
    {
      command: 'node dist/src/main.js',
      cwd: '../api',
      port: apiPort,
      reuseExistingServer: false,
      env: {
        NODE_ENV: 'test',
        PORT: String(apiPort),
        DATABASE_URL: databaseUrl,
        WEB_ORIGIN: `http://localhost:${webPort}`,
        JWT_ACCESS_SECRET: 'e2e-access-secret-at-least-32-characters',
        JWT_REFRESH_SECRET: 'e2e-refresh-secret-at-least-32-characters',
        EMAIL_PROVIDER: 'console',
        MAIL_OUTBOX_FILE: MAIL_OUTBOX,
        AUTH_RATE_LIMIT_PER_MINUTE: '200',
        STORAGE_DRIVER: 'memory',
      },
    },
    {
      command: `pnpm exec next start -p ${webPort}`,
      port: webPort,
      reuseExistingServer: false,
      env: { API_URL: `http://localhost:${apiPort}` },
    },
  ],
});
