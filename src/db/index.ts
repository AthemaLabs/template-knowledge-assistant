import { drizzle } from "drizzle-orm/node-postgres";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { Pool } from "pg";
import { requireDatabaseUrl } from "@/lib/env";
import * as schema from "./schema";

// The runtime database handle (node-postgres pool), created lazily so builds
// and secretless tests never open a connection. Repositories and routes take
// a `Db` parameter defaulting to getDb() — tests pass an in-process PGlite
// database with the same schema instead (src/test/db.ts), so `Db` is the
// driver-agnostic drizzle type both drivers satisfy.
export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

let pool: Pool | null = null;
let db: Db | null = null;

export function getDb(): Db {
  if (db === null) {
    pool = new Pool({ connectionString: requireDatabaseUrl() });
    db = drizzle(pool, { schema });
  }
  return db;
}

export async function closeDb(): Promise<void> {
  if (pool !== null) {
    await pool.end();
    pool = null;
    db = null;
  }
}

export { schema };
