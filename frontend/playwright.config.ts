import { defineConfig, devices } from '@playwright/test'

/**
 * End-to-end tests against the real stack: the production build served by `vite preview`
 * and the FastAPI backend (must already be running on :8000 with Firestore credentials).
 *   cd backend && .venv\Scripts\python -m uvicorn app.main:app --port 8000
 *   cd frontend && npm run build && npm run test:e2e
 * frontend/.env must hold the Firebase web config (the platform cannot be opened without sign-in).
 */
export default defineConfig({
  testDir: './e2e',
  // Every platform page requires sign-in: a disposable verified test account is created for the run and deleted afterwards.
  globalSetup: './e2e/global-setup.ts',
  globalTeardown: './e2e/global-teardown.ts',
  timeout: 45_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 2,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:5173',
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'npx vite preview --port 5173 --strictPort',
    url: 'http://localhost:5173',
    reuseExistingServer: true,
    timeout: 60_000,
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } }, testIgnore: /responsive\.spec\.ts/ },
    { name: 'mobile', use: { ...devices['Pixel 7'] }, testMatch: /responsive\.spec\.ts/ },
  ],
})
