import { defineConfig } from "@playwright/test";
process.env.E2E_OPERATOR_SECRET ??= crypto.randomUUID();
const baseURL = "http://127.0.0.1:3217";
export default defineConfig({
  testDir: "e2e",
  timeout: 60000,
  use: {
    baseURL,
    channel: process.platform === "win32" ? "msedge" : "chromium",
  },
  webServer: {
    command: "npx tsx scripts/browser.ts",
    url: baseURL + "/api/health",
    reuseExistingServer: false,
  },
});
