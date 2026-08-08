import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Pool } from "pg";

// The one migration entry point, shared by the `db:migrate` script and the
// boot-time auto-migrate (src/instrumentation.ts). Idempotent — applied
// migrations are skipped — so running it on every boot is safe and keeps a
// deployed instance's schema current without a separate deploy step.
export async function applyMigrations(databaseUrl: string): Promise<void> {
  const pool = new Pool({ connectionString: databaseUrl });
  try {
    await migrate(drizzle(pool), { migrationsFolder: "./drizzle" });
  } finally {
    await pool.end();
  }
}
