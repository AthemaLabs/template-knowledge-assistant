// Next.js instrumentation hook — runs once at server start (never during
// build or tests). With a database configured it applies any pending
// migrations (idempotent — this IS the deploy migration step) and boots the
// in-process job runner. The observability shim self-gates on
// OTEL_EXPORTER_OTLP_ENDPOINT and no-ops when unset — installed-but-dark,
// like every optional module.
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  await import("../observability/athema-otel.mjs");
  const databaseUrl = process.env.DATABASE_URL;
  if (databaseUrl) {
    // Single-instance posture (v1): no cross-instance lock — before scaling to
    // multiple replicas, wrap this in a Postgres advisory lock so concurrent
    // boots don't race the migrator.
    const { applyMigrations } = await import("@/db/apply-migrations");
    await applyMigrations(databaseUrl);
    console.log("[db] migrations current");
    const { startJobs } = await import("@/lib/jobs");
    await startJobs(databaseUrl);
  }
}
