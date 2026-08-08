import { z } from "zod";

// Environment access, validated once and cached. Two rules govern this file:
//
// 1. Core values (DATABASE_URL, auth secrets) are *generated app-internal*
//    config — they exist from provision time. They are still optional at parse
//    time so `next build` and the secretless test suite never require an
//    environment; anything that truly needs them calls the require* helper and
//    gets a clear error at use time instead of a crash at import time.
// 2. Feature modules are installed-but-dark: each derives an `enabled` flag
//    from its env vars and no-ops cleanly when unset. The app must always
//    boot, always demo, and pass its whole test suite with zero secrets set.
//    The variables and where to get them are declared (names, never values)
//    in adws/adw_config.json → env_manifest.
const schema = z.object({
  DATABASE_URL: z.string().url().optional(),
  BETTER_AUTH_SECRET: z.string().min(16).optional(),
  BETTER_AUTH_URL: z.string().url().optional(),
  // Billing module (Stripe). Prefer restricted, test-mode keys to start.
  STRIPE_SECRET_KEY: z.string().min(1).optional(),
  STRIPE_WEBHOOK_SECRET: z.string().min(1).optional(),
  STRIPE_PRICE_ID: z.string().min(1).optional(),
  // Agent module (Claude) — the grounded space assistant.
  ANTHROPIC_API_KEY: z.string().min(1).optional(),
  // Embeddings module (Voyage) — semantic rerank over the lexical retrieval.
  VOYAGE_API_KEY: z.string().min(1).optional(),
  // Observability shim (athema-owned pair; auto-provisioned later — leave unset).
  OTEL_EXPORTER_OTLP_ENDPOINT: z.string().url().optional(),
  OTEL_EXPORTER_OTLP_HEADERS: z.string().min(1).optional(),
});

export type Env = z.infer<typeof schema>;

let cached: Env | null = null;

export function env(): Env {
  if (cached === null) {
    const parsed = schema.safeParse(process.env);
    if (!parsed.success) {
      const issues = parsed.error.issues
        .map((i) => `${i.path.join(".")}: ${i.message}`)
        .join("; ");
      throw new Error(`Invalid environment: ${issues}`);
    }
    cached = parsed.data;
  }
  return cached;
}

/** Test seam: reset the cache after mutating process.env. */
export function resetEnvCache(): void {
  cached = null;
}

export function requireDatabaseUrl(): string {
  const url = env().DATABASE_URL;
  if (!url) {
    throw new Error(
      "DATABASE_URL is not set. Provision a Postgres database and set it (see .env.example).",
    );
  }
  return url;
}

/** The dark-module truth: which optional features are lit in this environment. */
export function features() {
  const e = env();
  return {
    billing: Boolean(e.STRIPE_SECRET_KEY && e.STRIPE_WEBHOOK_SECRET),
    agent: Boolean(e.ANTHROPIC_API_KEY),
    embeddings: Boolean(e.VOYAGE_API_KEY),
    telemetry: Boolean(e.OTEL_EXPORTER_OTLP_ENDPOINT),
  };
}
