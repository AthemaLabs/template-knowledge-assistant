import { afterEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { askSpaceAssistant, buildSystemPrompt, extractCitations } from "./assistant";
import { resetEnvCache } from "./env";
import { createTestDb, createTestUser } from "@/test/db";
import { createSpace } from "./spaces";
import { ingestDocument } from "./documents";
import * as schema from "@/db/schema";
import type { SearchHit } from "./retrieval";

afterEach(() => {
  delete process.env.ANTHROPIC_API_KEY;
  resetEnvCache();
});

const hit = (n: number, title: string): SearchHit => ({
  chunkId: `00000000-0000-0000-0000-00000000000${n}`,
  documentId: `10000000-0000-0000-0000-00000000000${n}`,
  documentTitle: title,
  seq: 0,
  content: `Content of ${title}`,
  score: 1,
});

describe("citations contract (prompt ↔ parser)", () => {
  it("numbers context blocks and the parser maps used markers back to chunks", () => {
    const hits = [hit(1, "Alpha"), hit(2, "Beta")];
    const system = buildSystemPrompt(hits);
    expect(system).toContain("[1] (Alpha)");
    expect(system).toContain("[2] (Beta)");
    const citations = extractCitations("Fact [2]. Another fact [2].", hits);
    expect(citations).toHaveLength(1);
    expect(citations[0]).toMatchObject({ marker: 2, documentTitle: "Beta" });
  });

  it("markers outside the provided context are dropped, not invented", () => {
    const citations = extractCitations("Claim [1] and bogus [7].", [hit(1, "Only")]);
    expect(citations.map((c) => c.marker)).toEqual([1]);
  });
});

describe("space assistant (mock model — no key, no network)", () => {
  it("is dark without ANTHROPIC_API_KEY", async () => {
    resetEnvCache();
    const { db, close } = await createTestDb();
    try {
      const result = await askSpaceAssistant(db, "u", "some-id", null, "hello");
      expect(result).toEqual({ error: "not_configured" });
    } finally {
      await close();
    }
  });

  it("grounds the call in retrieved chunks and persists the cited exchange", async () => {
    process.env.ANTHROPIC_API_KEY = "sk-ant-test";
    resetEnvCache();
    const { db, close } = await createTestDb();
    try {
      const owner = await createTestUser(db);
      const space = await createSpace(db, owner, { name: "Corpus" });
      await ingestDocument(db, space.id, {
        title: "Starter care",
        content: "Sourdough starter needs daily feeding with flour and water.",
      });
      let seenSystem = "";
      const result = await askSpaceAssistant(
        db,
        owner,
        space.id,
        null,
        "How often do I feed the starter?",
        async (system) => {
          seenSystem = system;
          return "Feed it daily [1].";
        },
      );
      expect("error" in result).toBe(false);
      if ("error" in result) return;
      expect(seenSystem).toContain("Starter care");
      expect(seenSystem).toContain("[1]");
      expect(result.citations).toHaveLength(1);
      expect(result.citations[0].documentTitle).toBe("Starter care");
      const stored = await db.query.messages.findMany({
        where: eq(schema.messages.conversationId, result.conversationId),
      });
      expect(stored.map((m) => m.role)).toEqual(["user", "assistant"]);
      expect(stored[1].citations).toHaveLength(1);
    } finally {
      await close();
    }
  });

  it("a failing lit model call is a typed error with no dangling messages", async () => {
    process.env.ANTHROPIC_API_KEY = "sk-ant-test";
    resetEnvCache();
    const { db, close } = await createTestDb();
    try {
      const owner = await createTestUser(db);
      const space = await createSpace(db, owner, { name: "Corpus" });
      const result = await askSpaceAssistant(db, owner, space.id, null, "hi", async () => {
        throw new Error("api down");
      });
      expect(result).toEqual({ error: "model_error" });
      expect(await db.query.messages.findMany()).toEqual([]);
    } finally {
      await close();
    }
  });

  it("continues an existing conversation and rejects a foreign one", async () => {
    process.env.ANTHROPIC_API_KEY = "sk-ant-test";
    resetEnvCache();
    const { db, close } = await createTestDb();
    try {
      const owner = await createTestUser(db, "owner");
      const stranger = await createTestUser(db, "stranger");
      const space = await createSpace(db, owner, { name: "Corpus" });
      const first = await askSpaceAssistant(db, owner, space.id, null, "hi", async () => "yo");
      if ("error" in first) throw new Error("unexpected");
      const second = await askSpaceAssistant(
        db,
        owner,
        space.id,
        first.conversationId,
        "again",
        async () => "still here",
      );
      if ("error" in second) throw new Error("unexpected");
      expect(second.conversationId).toBe(first.conversationId);
      // A stranger cannot use the owner's space at all.
      const denied = await askSpaceAssistant(db, stranger, space.id, null, "?", async () => {
        throw new Error("model must not be called");
      });
      expect(denied).toEqual({ error: "not_found" });
    } finally {
      await close();
    }
  });
});
