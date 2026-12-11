import { defineConfig } from "@playwright/test";

export const E2E_ADMIN = { email: "test@efficialabs.com", password: "e2e-admin-password" };

const env = {
  DATABASE_PATH: "data/e2e.db",
  OPENROUTER_API_KEY: "",
  ADMIN_EMAIL: E2E_ADMIN.email,
  ADMIN_PASSWORD: E2E_ADMIN.password,
  NEXT_TELEMETRY_DISABLED: "1",
};

export default defineConfig({
  testDir: "e2e",
  timeout: 120_000,
  workers: 1,
  use: { baseURL: "http://localhost:3200", channel: process.env.PW_CHANNEL ?? "chrome", trace: "retain-on-failure" },
  projects: [
    { name: "setup", testMatch: /auth\.setup\.ts/ },
    { name: "app", testMatch: /\.spec\.ts/, dependencies: ["setup"], use: { storageState: "data/e2e-admin.json" } },
  ],
  webServer: {
    // A fresh database each time: demo data plus the admin from ADMIN_EMAIL / ADMIN_PASSWORD.
    command: "rm -f data/e2e.db data/e2e.db-* && npm run seed && npx next dev -p 3200",
    url: "http://localhost:3200/login",
    env,
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
