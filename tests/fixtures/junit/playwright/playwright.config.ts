// Runs only the example suite in this folder, for generate.sh. One retry, so
// the flaky test shows how Playwright reports a test that passed on a retry.
import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: import.meta.dirname,
  testMatch: "*.sample.ts",
  outputDir: `${import.meta.dirname}/test-results`,
  retries: 1,
  workers: 1,
  reporter: [["junit"]],
});
