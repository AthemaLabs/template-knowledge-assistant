import { applyMigrations } from "./apply-migrations";

// `npm run db:migrate` — applies the committed migrations in drizzle/ to
// DATABASE_URL. The same migrations also auto-apply at server boot
// (src/instrumentation.ts), so this script is for local setup and CI.
async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error("DATABASE_URL is not set (see .env.example)");
    process.exit(1);
  }
  await applyMigrations(url);
  console.log("migrations applied");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
