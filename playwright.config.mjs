import { defineConfig } from "@playwright/test";

const clientPort = process.env.TEST_CLIENT_PORT || "3320";
const apiPort = process.env.TEST_API_PORT || "8320";
const databasePort = process.env.TEST_DATABASE_PORT || "8321";
const baseURL = `http://127.0.0.1:${clientPort}`;

export default defineConfig({
  testDir: "./tests",
  workers: 1,
  timeout: 60000,
  reporter: "list",
  use: { baseURL, trace: "retain-on-failure" },
  webServer: process.env.TEST_DEPLOYED === "1" ? undefined : {
    command: "npm run dev:live -- --temp-db",
    url: `${baseURL}/signin`,
    timeout: 90000,
    gracefulShutdown: { signal: "SIGTERM", timeout: 5000 },
    env: {
      CLIENT_PORT: clientPort,
      API_PORT: apiPort,
      DATABASE_PORT: databasePort,
      PLAYWRIGHT_TEST: "1",
      NEXT_TELEMETRY_DISABLED: "1",
    },
  },
});
