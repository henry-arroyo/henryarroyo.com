import { defineConfig, devices } from "@playwright/test";

/** Runs against the production build: `npm run build` first. */
export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: true,
  reporter: "list",
  use: { baseURL: "http://localhost:4327", launchOptions: { args: ["--enable-unsafe-swiftshader"] } },
  webServer: { command: "npm run preview -- --port 4327", url: "http://localhost:4327", reuseExistingServer: true },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "phone", use: { ...devices["Pixel 7"] }, testMatch: /(access|phone)\.spec/ },
  ],
});
