import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { account, session, spaces, user, verification } from "@/db/schema";
import { getDb, type Db } from "@/db";
import { env } from "@/lib/env";
import { ingestDocument } from "@/lib/documents";
import { APP_NAME } from "@/lib/app-name";

/**
 * Better Auth server config — email + password, Drizzle adapter.
 *
 * Built as a lazy factory (`getAuth()`), never at module load: builds and the
 * secretless test suite must not require a database or env. Tests construct
 * their own instance over PGlite via `createAuth(db)`.
 *
 * Extension conventions (see CLAUDE.md): add social providers here
 * (`socialProviders`), keep this module the only Better Auth coupling point.
 */
export function createAuth(db: Db) {
  return betterAuth({
    baseURL: env().BETTER_AUTH_URL,
    secret: env().BETTER_AUTH_SECRET,
    database: drizzleAdapter(db, {
      provider: "pg",
      schema: { user, session, account, verification },
    }),
    emailAndPassword: {
      enabled: true,
    },
    databaseHooks: {
      user: {
        create: {
          // Every new account starts with a welcome space holding one indexed
          // starter document, so the first search works immediately (and the
          // e2e journey has something real). Ingestion runs the real pipeline.
          after: async (created) => {
            const [space] = await db
              .insert(spaces)
              .values({
                ownerId: created.id,
                name: `Welcome to ${APP_NAME}`,
                description: "Your first space. Add documents, then ask about them.",
              })
              .returning();
            await ingestDocument(db, space.id, {
              title: "Getting started",
              content: [
                `# Getting started with ${APP_NAME}`,
                "",
                "A space holds a corpus of documents. Add documents by pasting text, then search them — or connect the assistant and ask questions with cited answers.",
                "",
                "Search works with zero keys: it runs on Postgres full-text search. The assistant lights up when ANTHROPIC_API_KEY is connected; semantic rerank lights up with VOYAGE_API_KEY.",
                "",
                "Share a space read-only with a link from the space page. Regenerate the link to revoke access.",
              ].join("\n"),
            });
          },
        },
      },
    },
  });
}

export type Auth = ReturnType<typeof createAuth>;

let cached: Auth | null = null;

export function getAuth(): Auth {
  if (cached === null) {
    cached = createAuth(getDb());
  }
  return cached;
}
