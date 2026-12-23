import { defineConfig } from '@playwright/test';

/** Drives the built app in Chromium. `npm run test:e2e` builds first. */
export default defineConfig({
  testDir: 'test/e2e',
  fullyParallel: true,
  reporter: 'list',
  use: {
    baseURL: 'http://localhost:5217',
    viewport: { width: 1440, height: 900 },
    launchOptions: {
      args: ['--autoplay-policy=no-user-gesture-required'],
      ...(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {}),
    },
  },
  webServer: { command: 'vite preview --port 5217 --strictPort --bypass-lock', url: 'http://localhost:5217', reuseExistingServer: false },
});
