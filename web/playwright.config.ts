import { defineConfig, devices } from "@playwright/test";

const WEB_PORT = 5288;
const MOCK_PORT = 4288;

export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  reporter: "list",
  use: { baseURL: `http://localhost:${WEB_PORT}`, trace: "on-first-retry" },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: [
    {
      command: "pnpm exec tsx e2e/support/mock-server.ts",
      env: { PORT: String(MOCK_PORT) },
      url: `http://localhost:${MOCK_PORT}/api/v1/projects`,
      reuseExistingServer: false,
    },
    {
      command: `pnpm exec vite --port ${WEB_PORT} --strictPort`,
      env: { NEBULA_API_URL: `http://localhost:${MOCK_PORT}` },
      url: `http://localhost:${WEB_PORT}`,
      reuseExistingServer: false,
    },
  ],
});
