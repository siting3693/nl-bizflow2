import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

export default defineConfig({
  test: {
    include: ["tests/**/*.test.ts"],
    // Security tests run sequentially against shared emulators.
    fileParallelism: false,
    testTimeout: 30000,
    hookTimeout: 60000,
    env: {
      // Test-only demo project; emulators only — never a real project.
      FIREBASE_PROJECT_ID: "demo-nlbizflow-test",
      FIRESTORE_EMULATOR_HOST: "127.0.0.1:8080",
      FIREBASE_AUTH_EMULATOR_HOST: "127.0.0.1:9099",
    },
  },
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      // The server-only guard package throws outside React Server Components.
      // Tests import real server modules directly, so stub the guard here —
      // it enforces a bundler boundary, not a runtime one.
      "server-only": fileURLToPath(
        new URL("./tests/helpers/server-only-stub.ts", import.meta.url)
      ),
    },
  },
});
