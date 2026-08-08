import { afterEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import {
  CHUNK_MAX_CHARS,
  CHUNK_OVERLAP_CHARS,
  chunkText,
  searchChunks,
} from "./retrieval";
import { resetEnvCache } from "./env";
import { createTestDb, createTestUser } from "@/test/db";
import { createSpace } from "./spaces";
import { ingestDocument } from "./documents";
import * as schema from "@/db/schema";

afterEach(() => {
  delete process.env.VOYAGE_API_KEY;
  resetEnvCache();
});

describe("chunkText (deterministic chunker)", () => {
  it("is deterministic and paragraph-packing", () => {
    const text = "First paragraph.\n\nSecond paragraph.\n\nThird.";
    const a = chunkText(text);
    const b = chunkText(text);
    expect(a).toEqual(b);
    expect(a).toHaveLength(1); // small paragraphs pack into one chunk
    expect(a[0]).toContain("First paragraph.");
    expect(a[0]).toContain("Third.");
  });

  it("starts a new chunk when the pack would overflow", () => {
    const para = "x".repeat(700);
    const out = chunkText(`${para}\n\n${para}`);
    expect(out).toHaveLength(2);
  });

  it("headings start a new logical paragraph even without a blank line", () => {
    // The first paragraph nearly fills a chunk, so the heading-started
    // paragraph can't pack with it — proving the heading split happened.
    const out = chunkText(`${"a".repeat(1190)}\n# Heading\nbody`);
    expect(out).toHaveLength(2);
    expect(out[1].startsWith("# Heading")).toBe(true);
  });

  it("hard-splits an oversized paragraph with overlap", () => {
    const big = "y".repeat(CHUNK_MAX_CHARS * 2);
    const out = chunkText(big);
    expect(out.length).toBeGreaterThan(1);
    for (const piece of out) {
      expect(piece.length).toBeLessThanOrEqual(CHUNK_MAX_CHARS);
    }
    // Overlap: the second piece re-covers the tail of the first.
    const tail = out[0].slice(-CHUNK_OVERLAP_CHARS);
    expect(out[1].startsWith(tail)).toBe(true);
  });

  it("empty input yields no chunks", () => {
    expect(chunkText("   \n\n  ")).toEqual([]);
  });
});

describe("searchChunks (FTS + optional rerank)", () => {
  it("finds the planted phrase and ranks the right document first", async () => {
    const { db, close } = await createTestDb();
    try {
      const owner = await createTestUser(db);
      const space = await createSpace(db, owner, { name: "Corpus" });
      await ingestDocument(db, space.id, {
        title: "Baking",
        content: "Sourdough starter needs daily feeding with flour and water.",
      });
      await ingestDocument(db, space.id, {
        title: "Gardening",
        content: "Tomato seedlings need six hours of direct sunlight.",
      });
      const hits = await searchChunks(db, space.id, "sourdough feeding");
      expect(hits.length).toBeGreaterThan(0);
      expect(hits[0].documentTitle).toBe("Baking");
      expect(hits[0].content).toContain("Sourdough");
    } finally {
      await close();
    }
  });

  it("question-shaped queries fall back to OR when strict AND misses", async () => {
    const { db, close } = await createTestDb();
    try {
      const owner = await createTestUser(db);
      const space = await createSpace(db, owner, { name: "Corpus" });
      await ingestDocument(db, space.id, {
        title: "Starter care",
        content: "Sourdough starter needs daily feeding with flour and water.",
      });
      // "often" appears nowhere — strict AND misses; the OR fallback hits.
      const hits = await searchChunks(db, space.id, "How often do I feed the starter?");
      expect(hits.length).toBeGreaterThan(0);
      expect(hits[0].documentTitle).toBe("Starter care");
    } finally {
      await close();
    }
  });

  it("scopes to the space (no cross-space leakage)", async () => {
    const { db, close } = await createTestDb();
    try {
      const owner = await createTestUser(db);
      const mine = await createSpace(db, owner, { name: "Mine" });
      const other = await createSpace(db, owner, { name: "Other" });
      await ingestDocument(db, other.id, {
        title: "Secret",
        content: "The zebra password is xylophone.",
      });
      const hits = await searchChunks(db, mine.id, "zebra xylophone");
      expect(hits).toEqual([]);
    } finally {
      await close();
    }
  });

  it("reranks by cosine when embeddings are lit (injected query embedder)", async () => {
    const { db, close } = await createTestDb();
    try {
      const owner = await createTestUser(db);
      const space = await createSpace(db, owner, { name: "Corpus" });
      await ingestDocument(db, space.id, {
        title: "A",
        content: "Alpha document about kites and windy weather.",
      });
      await ingestDocument(db, space.id, {
        title: "B",
        content: "Beta document about kites and calm weather.",
      });
      // Hand-set embeddings: B is closest to the query vector.
      const rows = await db.query.chunks.findMany();
      for (const row of rows) {
        const doc = await db.query.documents.findFirst({
          where: eq(schema.documents.id, row.documentId),
        });
        await db
          .update(schema.chunks)
          .set({ embedding: doc?.title === "B" ? [1, 0] : [0, 1] })
          .where(eq(schema.chunks.id, row.id));
      }
      process.env.VOYAGE_API_KEY = "pa-test";
      resetEnvCache();
      const hits = await searchChunks(db, space.id, "kites weather", 8, async () => [1, 0]);
      expect(hits[0].documentTitle).toBe("B");
    } finally {
      await close();
    }
  });

  it("fails soft to lexical order when the query embedder throws", async () => {
    const { db, close } = await createTestDb();
    try {
      const owner = await createTestUser(db);
      const space = await createSpace(db, owner, { name: "Corpus" });
      await ingestDocument(db, space.id, {
        title: "Only",
        content: "Lonely fact about llamas.",
      });
      process.env.VOYAGE_API_KEY = "pa-test";
      resetEnvCache();
      const hits = await searchChunks(db, space.id, "llamas", 8, async () => {
        throw new Error("embeddings down");
      });
      expect(hits).toHaveLength(1);
      expect(hits[0].documentTitle).toBe("Only");
    } finally {
      await close();
    }
  });
});
