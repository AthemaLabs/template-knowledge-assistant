import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";
import { ingestDocument } from "@/lib/documents";

// `npm run db:seed` — a demo user + a seeded space with indexed documents so
// a fresh local database boots interesting (search works immediately). The
// demo user has no credentials (no account row), so it can never sign in;
// sign up normally to get your own account (every new sign-up also receives a
// welcome space — see src/lib/auth.ts). Ingestion runs the REAL pipeline, so
// the seeded chunks and full-text index are genuine.
async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error("DATABASE_URL is not set (see .env.example)");
    process.exit(1);
  }
  const pool = new Pool({ connectionString: url });
  const db = drizzle(pool, { schema });
  try {
    const [demo] = await db
      .insert(schema.user)
      .values({
        id: "seed-demo-user",
        name: "Demo",
        email: "demo@example.invalid",
        emailVerified: true,
      })
      .onConflictDoNothing({ target: schema.user.id })
      .returning();
    if (!demo) {
      console.log("seed already applied — nothing to do");
      return;
    }
    const [space] = await db
      .insert(schema.spaces)
      .values({
        ownerId: demo.id,
        name: "Sample: field guide",
        description: "A seeded example space — safe to delete.",
      })
      .returning();
    await ingestDocument(db, space.id, {
      title: "Sourdough starter care",
      content: [
        "# Sourdough starter care",
        "",
        "Feed the starter every 24 hours at room temperature: discard half, add equal parts flour and water by weight.",
        "",
        "A healthy starter doubles within 6 hours of feeding and smells pleasantly sour, like yogurt. Grey liquid on top (hooch) means it is hungry — stir it back in and feed.",
      ].join("\n"),
    });
    await ingestDocument(db, space.id, {
      title: "Basic loaf timeline",
      content: [
        "# Basic loaf timeline",
        "",
        "Mix flour, water, salt, and ripe starter in the morning. Bulk ferment 4-6 hours with folds every 45 minutes.",
        "",
        "Shape, then cold-proof overnight in the fridge. Bake at 240C in a covered pot for 20 minutes, then uncovered for 20 more.",
      ].join("\n"),
    });
    console.log("seeded demo user + sample space with indexed documents");
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
