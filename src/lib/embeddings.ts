import { env, features } from "@/lib/env";

// Embeddings module (Voyage) — installed but DARK until VOYAGE_API_KEY is
// connected. Retrieval works fully without it (Postgres FTS); with it, chunks
// are embedded at ingest and search reranks the candidate pool by cosine
// similarity. Plain `fetch` against the Voyage REST API — deliberately no SDK
// dependency. Errors here must never break ingestion or search: callers treat
// a throw as "continue lexical" (fail-soft is the module's law).

export class EmbeddingsNotConfiguredError extends Error {
  constructor() {
    super("VOYAGE_API_KEY is not connected");
    this.name = "EmbeddingsNotConfiguredError";
  }
}

/** Pinned model — small, cheap, strong enough for personal-corpus rerank. */
export const EMBEDDINGS_MODEL = "voyage-3.5-lite";

const VOYAGE_URL = "https://api.voyageai.com/v1/embeddings";
/** Voyage accepts up to 128 inputs per request. */
const BATCH_SIZE = 128;

/** The HTTP call behind a seam so tests inject a fake (no key, no network). */
export type EmbeddingCaller = (
  texts: string[],
  inputType: "document" | "query",
) => Promise<number[][]>;

async function voyageCaller(
  texts: string[],
  inputType: "document" | "query",
): Promise<number[][]> {
  const res = await fetch(VOYAGE_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${env().VOYAGE_API_KEY}`,
    },
    body: JSON.stringify({ model: EMBEDDINGS_MODEL, input: texts, input_type: inputType }),
  });
  if (!res.ok) {
    throw new Error(`Voyage embeddings request failed (${res.status})`);
  }
  const body = (await res.json()) as { data: { index: number; embedding: number[] }[] };
  const byIndex = [...body.data].sort((a, b) => a.index - b.index);
  return byIndex.map((d) => d.embedding);
}

/**
 * Embed texts, batching as needed. Returns null when the module is dark —
 * callers store null embeddings and retrieval stays lexical.
 */
export async function embedTexts(
  texts: string[],
  inputType: "document" | "query",
  caller: EmbeddingCaller = voyageCaller,
): Promise<number[][] | null> {
  if (!features().embeddings) return null;
  if (texts.length === 0) return [];
  const out: number[][] = [];
  for (let i = 0; i < texts.length; i += BATCH_SIZE) {
    const batch = texts.slice(i, i + BATCH_SIZE);
    out.push(...(await caller(batch, inputType)));
  }
  return out;
}

/** Cosine similarity over two vectors; 0 on mismatched/degenerate input. */
export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length === 0 || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}
