import { describe, expect, it } from "vitest";
import { eq, sql } from "drizzle-orm";
import { createTestDb, createTestUser } from "@/test/db";
import * as schema from "./schema";

// Proves the committed migration set builds a working database from scratch
// (every DB-backed test runs on PGlite + these migrations — no live Postgres,
// no secrets).
describe("migrations", () => {
  it("apply cleanly and support the exemplar vertical round-trip", async () => {
    const { db, close } = await createTestDb();
    try {
      const owner = await createTestUser(db);
      const [space] = await db
        .insert(schema.spaces)
        .values({ ownerId: owner, name: "First space" })
        .returning();
      const [doc] = await db
        .insert(schema.documents)
        .values({ spaceId: space.id, title: "First doc", content: "hello world" })
        .returning();
      expect(doc.status).toBe("indexed");
      await db
        .insert(schema.chunks)
        .values({ documentId: doc.id, spaceId: space.id, seq: 0, content: "hello world" });
      const found = await db.query.spaces.findFirst({
        where: eq(schema.spaces.id, space.id),
      });
      expect(found?.name).toBe("First space");
    } finally {
      await close();
    }
  });

  it("full-text search works through the migrated schema (the GIN index's expression)", async () => {
    const { db, close } = await createTestDb();
    try {
      const owner = await createTestUser(db);
      const [space] = await db
        .insert(schema.spaces)
        .values({ ownerId: owner, name: "S" })
        .returning();
      const [doc] = await db
        .insert(schema.documents)
        .values({ spaceId: space.id, title: "D", content: "irrelevant" })
        .returning();
      await db.insert(schema.chunks).values({
        documentId: doc.id,
        spaceId: space.id,
        seq: 0,
        content: "The quick brown fox jumps over the lazy dog",
      });
      const rows = await db
        .select({ id: schema.chunks.id })
        .from(schema.chunks)
        .where(
          sql`to_tsvector('english', ${schema.chunks.content}) @@ websearch_to_tsquery('english', ${"quick fox"})`,
        );
      expect(rows).toHaveLength(1);
    } finally {
      await close();
    }
  });

  it("cascade-delete: removing a user removes spaces, documents, and chunks", async () => {
    const { db, close } = await createTestDb();
    try {
      const owner = await createTestUser(db, "cascade-user");
      const [space] = await db
        .insert(schema.spaces)
        .values({ ownerId: owner, name: "Doomed" })
        .returning();
      const [doc] = await db
        .insert(schema.documents)
        .values({ spaceId: space.id, title: "Doomed doc", content: "bye" })
        .returning();
      await db
        .insert(schema.chunks)
        .values({ documentId: doc.id, spaceId: space.id, seq: 0, content: "bye" });
      await db.delete(schema.user).where(eq(schema.user.id, owner));
      expect(await db.query.spaces.findMany()).toHaveLength(0);
      expect(await db.query.documents.findMany()).toHaveLength(0);
      expect(await db.query.chunks.findMany()).toHaveLength(0);
    } finally {
      await close();
    }
  });
});
