import { afterEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { createTestDb, createTestUser } from "@/test/db";
import { createSpace } from "./spaces";
import { addDocument, deleteDocument, ingestDocument, listDocuments } from "./documents";
import { resetEnvCache } from "./env";
import * as schema from "@/db/schema";

afterEach(() => {
  delete process.env.VOYAGE_API_KEY;
  resetEnvCache();
  vi.unstubAllGlobals();
});

describe("documents + synchronous ingestion (PGlite)", () => {
  it("ingest chunks and indexes immediately (searchable on return)", async () => {
    const { db, close } = await createTestDb();
    try {
      const owner = await createTestUser(db);
      const space = await createSpace(db, owner, { name: "Corpus" });
      const doc = await ingestDocument(db, space.id, {
        title: "Note",
        content: "Alpha paragraph.\n\nBeta paragraph.",
      });
      expect(doc.status).toBe("indexed");
      const chunks = await db.query.chunks.findMany({
        where: eq(schema.chunks.documentId, doc.id),
      });
      expect(chunks.length).toBeGreaterThan(0);
      expect(chunks[0].spaceId).toBe(space.id);
      expect(chunks[0].embedding).toBeNull(); // embeddings dark → lexical-only
    } finally {
      await close();
    }
  });

  it("a failing (dark-lit) embeddings call never fails the ingest", async () => {
    const { db, close } = await createTestDb();
    try {
      process.env.VOYAGE_API_KEY = "pa-bogus";
      resetEnvCache();
      vi.stubGlobal(
        "fetch",
        vi.fn(async () => {
          throw new Error("network down");
        }),
      );
      const owner = await createTestUser(db);
      const space = await createSpace(db, owner, { name: "Corpus" });
      const doc = await ingestDocument(db, space.id, {
        title: "Resilient",
        content: "Still indexed lexically.",
      });
      expect(doc.status).toBe("indexed");
      const chunks = await db.query.chunks.findMany({
        where: eq(schema.chunks.documentId, doc.id),
      });
      expect(chunks).toHaveLength(1);
      expect(chunks[0].embedding).toBeNull();
    } finally {
      await close();
    }
  });

  it("lit embeddings are stored on chunks at ingest", async () => {
    const { db, close } = await createTestDb();
    try {
      process.env.VOYAGE_API_KEY = "pa-test";
      resetEnvCache();
      vi.stubGlobal(
        "fetch",
        vi.fn(async () =>
          new Response(
            JSON.stringify({ data: [{ index: 0, embedding: [0.1, 0.2] }] }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          ),
        ),
      );
      const owner = await createTestUser(db);
      const space = await createSpace(db, owner, { name: "Corpus" });
      const doc = await ingestDocument(db, space.id, {
        title: "Embedded",
        content: "One small paragraph.",
      });
      const chunks = await db.query.chunks.findMany({
        where: eq(schema.chunks.documentId, doc.id),
      });
      expect(chunks[0].embedding).toEqual([0.1, 0.2]);
    } finally {
      await close();
    }
  });

  it("addDocument enforces ownership (a foreign space reads as not-found)", async () => {
    const { db, close } = await createTestDb();
    try {
      const owner = await createTestUser(db, "owner");
      const stranger = await createTestUser(db, "stranger");
      const space = await createSpace(db, owner, { name: "Private" });
      const denied = await addDocument(db, stranger, space.id, {
        title: "Nope",
        content: "x",
      });
      expect(denied).toBeNull();
      expect(await listDocuments(db, stranger, space.id)).toBeNull();
    } finally {
      await close();
    }
  });

  it("delete removes the document and cascades its chunks", async () => {
    const { db, close } = await createTestDb();
    try {
      const owner = await createTestUser(db);
      const space = await createSpace(db, owner, { name: "Corpus" });
      const doc = await ingestDocument(db, space.id, { title: "Gone", content: "bye" });
      expect(await deleteDocument(db, owner, space.id, doc.id)).toBe(true);
      const chunks = await db.query.chunks.findMany();
      expect(chunks).toEqual([]);
    } finally {
      await close();
    }
  });
});
