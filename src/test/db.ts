import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import * as schema from "@/db/schema";

// Test databases: real Postgres semantics, in-process, zero external services
// or secrets — the committed migrations are applied to an ephemeral PGlite
// instance, so every DB-backed test also exercises the migration set.
export type TestDb = ReturnType<typeof drizzle<typeof schema>>;

export async function createTestDb(): Promise<{ db: TestDb; close: () => Promise<void> }> {
  const client = new PGlite();
  const db = drizzle(client, { schema });
  await migrate(db, { migrationsFolder: "./drizzle" });
  return {
    db,
    close: async () => {
      await client.close();
    },
  };
}

export async function createTestUser(db: TestDb, id = "test-user"): Promise<string> {
  await db.insert(schema.user).values({
    id,
    name: `User ${id}`,
    email: `${id}@example.invalid`,
    emailVerified: true,
  });
  return id;
}
