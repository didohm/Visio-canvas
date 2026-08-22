import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  // Tests should be placed in the 'e2e' folder (default)
  testDir: "./e2e",
  timeout: 60000,
  use: {
    baseURL: "http://localhost:8080",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
});