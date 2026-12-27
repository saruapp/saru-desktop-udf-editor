import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  timeout: 120_000,
  use: {
    baseURL: process.env.UDF_APP_URL ?? 'http://localhost:3100',
  },
  reporter: [['line']],
});
