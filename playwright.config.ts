import { defineConfig, devices } from "@playwright/test";
import { config } from "dotenv";

// Load environment variables from .env.local
config({ path: ".env.local" });

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 3 : undefined,
  failOnFlakyTests: !!process.env.CI,
  reporter: "html",
  // Post-auth navigations bounce through server-component gates that the CI
  // dev server compiles on first hit; the 5s default is too tight under
  // 3-worker load (and failOnFlakyTests means a retry-pass still fails CI).
  expect: { timeout: 15 * 1000 },
  use: {
    // Dedicated test port so e2e never collides with another app on 3000.
    baseURL: "http://localhost:3100",
    trace: "on-first-retry",
    timezoneId: "UTC",
  },
  projects: [
    {
      name: "setup",
      testMatch: /(^|\/)auth\.setup\.ts$/,
    },
    {
      name: "chromium",
      use: {
        ...devices["Desktop Chrome"],
        // Start signed in as the seeded test user. Specs that need a signed-out
        // state override this with `test.use({ storageState: ... })`.
        storageState: "playwright/.auth/user.json",
      },
      dependencies: ["setup"],
    },
  ],
  webServer: {
    // A PRODUCTION build/serve, not `next dev`: the dev server's on-demand
    // compilation triggers Fast Refresh remounts in already-open pages under
    // parallel-worker load, silently resetting client component state
    // mid-test (and its <nextjs-portal> overlay can steal clicks). Separate
    // dist dir so this never fights `npm run dev`'s lock on `.next`.
    // `exec` (not `npm run start`) so Playwright's shutdown signal reaches
    // next-server itself — otherwise it orphans and later runs silently
    // reuse a stale build via reuseExistingServer.
    command:
      "NEXT_DIST_DIR=.next-e2e npm run build && NEXT_DIST_DIR=.next-e2e exec node_modules/.bin/next start --port 3100",
    url: "http://localhost:3100",
    timeout: 240 * 1000,
    reuseExistingServer: !process.env.CI,
  },
});
