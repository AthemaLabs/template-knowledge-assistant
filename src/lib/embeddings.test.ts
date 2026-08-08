import { afterEach, describe, expect, it } from "vitest";
import { cosineSimilarity, embedTexts } from "./embeddings";
import { resetEnvCache } from "./env";

afterEach(() => {
  delete process.env.VOYAGE_API_KEY;
  resetEnvCache();
});

describe("embeddings module (installed-but-dark)", () => {
  it("is dark without VOYAGE_API_KEY (null — retrieval stays lexical)", async () => {
    resetEnvCache();
    const out = await embedTexts(["hello"], "document", async () => {
      throw new Error("caller must not run when dark");
    });
    expect(out).toBeNull();
  });

  it("batches inputs through the injected caller and preserves order", async () => {
    process.env.VOYAGE_API_KEY = "pa-test";
    resetEnvCache();
    const batches: number[] = [];
    const texts = Array.from({ length: 200 }, (_, i) => `t${i}`);
    const out = await embedTexts(texts, "document", async (batch) => {
      batches.push(batch.length);
      return batch.map((t) => [Number(t.slice(1))]);
    });
    expect(batches).toEqual([128, 72]);
    expect(out).toHaveLength(200);
    expect(out?.[0]).toEqual([0]);
    expect(out?.[199]).toEqual([199]);
  });

  it("empty input embeds to empty without calling out", async () => {
    process.env.VOYAGE_API_KEY = "pa-test";
    resetEnvCache();
    const out = await embedTexts([], "query", async () => {
      throw new Error("must not be called");
    });
    expect(out).toEqual([]);
  });
});

describe("cosineSimilarity", () => {
  it("identical direction = 1, orthogonal = 0", () => {
    expect(cosineSimilarity([1, 0], [2, 0])).toBeCloseTo(1);
    expect(cosineSimilarity([1, 0], [0, 5])).toBeCloseTo(0);
  });

  it("degenerate input reads as 0, never NaN", () => {
    expect(cosineSimilarity([], [])).toBe(0);
    expect(cosineSimilarity([1, 2], [1])).toBe(0);
    expect(cosineSimilarity([0, 0], [1, 1])).toBe(0);
  });
});
