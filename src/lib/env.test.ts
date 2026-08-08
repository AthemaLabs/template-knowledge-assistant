import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { env, features, requireDatabaseUrl, resetEnvCache } from "./env";

const MUTATED = [
  "DATABASE_URL",
  "STRIPE_SECRET_KEY",
  "STRIPE_WEBHOOK_SECRET",
  "STRIPE_PRICE_ID",
  "ANTHROPIC_API_KEY",
  "VOYAGE_API_KEY",
  "OTEL_EXPORTER_OTLP_ENDPOINT",
];

// Scrub ambient module vars up front: a dev with real keys exported must not
// see false "dark" failures locally (vitest's `env` map merges, not scrubs).
beforeAll(() => {
  for (const key of MUTATED) delete process.env[key];
  resetEnvCache();
});

afterEach(() => {
  for (const key of MUTATED) delete process.env[key];
  resetEnvCache();
});

describe("env", () => {
  it("parses a completely empty environment (the app always boots)", () => {
    resetEnvCache();
    expect(env()).toBeDefined();
  });

  it("rejects malformed values loudly", () => {
    process.env.DATABASE_URL = "not-a-url";
    resetEnvCache();
    expect(() => env()).toThrow(/DATABASE_URL/);
  });

  it("requireDatabaseUrl explains itself when unset", () => {
    resetEnvCache();
    expect(() => requireDatabaseUrl()).toThrow(/DATABASE_URL is not set/);
  });
});

describe("features (the installed-but-dark law)", () => {
  it("everything optional is dark with zero secrets", () => {
    resetEnvCache();
    expect(features()).toEqual({
      billing: false,
      agent: false,
      embeddings: false,
      telemetry: false,
    });
  });

  it("billing needs BOTH stripe vars", () => {
    process.env.STRIPE_SECRET_KEY = "sk_test_x";
    resetEnvCache();
    expect(features().billing).toBe(false);
    process.env.STRIPE_WEBHOOK_SECRET = "whsec_x";
    resetEnvCache();
    expect(features().billing).toBe(true);
  });

  it("agent lights on ANTHROPIC_API_KEY", () => {
    process.env.ANTHROPIC_API_KEY = "sk-ant-x";
    resetEnvCache();
    expect(features().agent).toBe(true);
  });

  it("embeddings light on VOYAGE_API_KEY", () => {
    process.env.VOYAGE_API_KEY = "pa-x";
    resetEnvCache();
    expect(features().embeddings).toBe(true);
  });
});
