import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "tests",
  testMatch: "**/*.spec.js",
  workers: 1,
  timeout: 45000,
  retries: 0,
  reporter: "list",
  use: {
    baseURL:
      "http://127.0.0.1:" + (process.env.BRIEFREADY_TEST_UI_PORT || "5173"),
    channel: process.env.BROWSER_CHANNEL || "chrome",
    viewport: { width: 1360, height: 850 },
    trace: "off",
    screenshot: "off",
    video: "off",
  },
});
