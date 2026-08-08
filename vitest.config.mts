import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
    // The suite must pass with zero secrets set (the installed-but-dark law);
    // DB-backed tests run against in-process PGlite, never a live database.
    // Note: tests that need an env var set/unset manage process.env themselves
    // (this `env` map merges into the ambient env — it does not scrub it).
    env: {},
    coverage: {
      provider: "v8",
      reporter: ["text", "lcov"],
      reportsDirectory: "coverage",
      include: ["src/lib/**", "src/db/**", "src/app/api/**"],
    },
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
    },
  },
});
