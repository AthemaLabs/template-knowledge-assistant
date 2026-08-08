import { defineConfig } from "drizzle-kit";

// Offline config: `npm run db:generate` diffs src/db/schema.ts against the
// committed migrations in drizzle/ — no database needed. Applying migrations
// is `npm run db:migrate` (src/db/migrate.ts, uses DATABASE_URL).
export default defineConfig({
  dialect: "postgresql",
  schema: "./src/db/schema.ts",
  out: "./drizzle",
});
