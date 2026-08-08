import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createAuth, type Auth } from "./auth";
import { resetEnvCache } from "./env";
import { createTestDb, type TestDb } from "@/test/db";
import * as schema from "@/db/schema";

// The full auth wiring over PGlite: Better Auth + the Drizzle adapter + our
// schema + the welcome-space hook, no live database and no secrets
// (BETTER_AUTH_SECRET is generated app-internal config, set inline here).
describe("auth", () => {
  let db: TestDb;
  let close: () => Promise<void>;
  let auth: Auth;

  beforeEach(async () => {
    process.env.BETTER_AUTH_SECRET = "test-secret-at-least-16-chars";
    process.env.BETTER_AUTH_URL = "http://localhost:3000";
    resetEnvCache();
    ({ db, close } = await createTestDb());
    auth = createAuth(db);
  });

  afterEach(async () => {
    await close();
    delete process.env.BETTER_AUTH_SECRET;
    delete process.env.BETTER_AUTH_URL;
    resetEnvCache();
  });

  it("sign-up creates the user and the welcome space with an indexed starter document", async () => {
    await auth.api.signUpEmail({
      body: { name: "Ada", email: "ada@example.invalid", password: "password123" },
    });
    const users = await db.query.user.findMany();
    expect(users).toHaveLength(1);
    expect(users[0].email).toBe("ada@example.invalid");
    const spaces = await db.query.spaces.findMany();
    expect(spaces).toHaveLength(1);
    expect(spaces[0].ownerId).toBe(users[0].id);
    expect(spaces[0].name).toMatch(/Welcome/);
    // The starter document ran the REAL ingestion pipeline: chunks exist, so
    // the first search works immediately.
    const documents = await db.query.documents.findMany();
    expect(documents).toHaveLength(1);
    expect(documents[0].status).toBe("indexed");
    const chunks = await db.query.chunks.findMany();
    expect(chunks.length).toBeGreaterThan(0);
  });

  it("sign-in with wrong password fails; right password yields a session token", async () => {
    await auth.api.signUpEmail({
      body: { name: "Ada", email: "ada@example.invalid", password: "password123" },
    });
    await expect(
      auth.api.signInEmail({
        body: { email: "ada@example.invalid", password: "wrong-password" },
      }),
    ).rejects.toThrow();
    const ok = await auth.api.signInEmail({
      body: { email: "ada@example.invalid", password: "password123" },
    });
    expect(ok.token).toBeTruthy();
    const sessions = await db.query.session.findMany();
    expect(sessions.length).toBeGreaterThan(0);
  });

  it("duplicate sign-up is rejected", async () => {
    const body = { name: "Ada", email: "ada@example.invalid", password: "password123" };
    await auth.api.signUpEmail({ body });
    await expect(auth.api.signUpEmail({ body })).rejects.toThrow();
    expect(await db.$count(schema.user)).toBe(1);
  });
});
