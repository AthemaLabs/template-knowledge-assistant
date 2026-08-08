import { and, desc, eq, sql } from "drizzle-orm";
import { chunks, documents } from "@/db/schema";
import type { Db } from "@/db";
import { features } from "@/lib/env";
import { cosineSimilarity, embedTexts } from "@/lib/embeddings";

// The retrieval seam — the RAG core, secretless by construction. Two layers:
//
// 1. `chunkText` — the pure, deterministic chunker (heading/paragraph-aware,
//    size-bounded). Same input, same chunks, always: ingestion stays testable
//    and re-runnable.
// 2. `searchChunks` — Postgres full-text search (websearch_to_tsquery over
//    the GIN expression index) is the ALWAYS-ON path: it works with zero
//    secrets. When the embeddings module is lit, the FTS candidate set is
//    cosine-reranked against the query embedding — and any embeddings error
//    fails soft back to lexical order, never breaking search.
//
// Extending retrieval (hybrid weighting, pgvector, a real reranker) happens
// behind this module's API — callers never see the strategy.

/** Max characters per chunk; a paragraph longer than this is hard-split. */
export const CHUNK_MAX_CHARS = 1200;
/** Overlap carried between hard-split pieces of an oversized paragraph. */
export const CHUNK_OVERLAP_CHARS = 150;
/** FTS candidates considered before (optional) rerank + truncation to k. */
const CANDIDATE_POOL = 40;

/**
 * Deterministic chunker: split on blank lines into paragraphs (markdown
 * headings start a new paragraph even without a blank line), then greedily
 * pack paragraphs into chunks of at most CHUNK_MAX_CHARS. An oversized
 * paragraph is hard-split with CHUNK_OVERLAP_CHARS of carried context.
 */
export function chunkText(content: string): string[] {
  const normalized = content.replace(/\r\n/g, "\n").trim();
  if (!normalized) return [];
  const paragraphs = normalized
    .split(/\n\s*\n/)
    .flatMap((p) => splitHeadings(p))
    .map((p) => p.trim())
    .filter((p) => p.length > 0);

  const chunks: string[] = [];
  let current = "";
  for (const para of paragraphs) {
    if (para.length > CHUNK_MAX_CHARS) {
      if (current) {
        chunks.push(current);
        current = "";
      }
      for (const piece of hardSplit(para)) chunks.push(piece);
      continue;
    }
    const candidate = current ? `${current}\n\n${para}` : para;
    if (candidate.length > CHUNK_MAX_CHARS) {
      chunks.push(current);
      current = para;
    } else {
      current = candidate;
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

function splitHeadings(paragraph: string): string[] {
  // A markdown heading line starts a new logical paragraph even when the
  // author didn't leave a blank line under it.
  const lines = paragraph.split("\n");
  const out: string[] = [];
  let current: string[] = [];
  for (const line of lines) {
    if (/^#{1,6}\s/.test(line) && current.length > 0) {
      out.push(current.join("\n"));
      current = [line];
    } else {
      current.push(line);
    }
  }
  if (current.length > 0) out.push(current.join("\n"));
  return out;
}

function hardSplit(text: string): string[] {
  const pieces: string[] = [];
  let start = 0;
  while (start < text.length) {
    const end = Math.min(start + CHUNK_MAX_CHARS, text.length);
    pieces.push(text.slice(start, end));
    if (end === text.length) break;
    start = end - CHUNK_OVERLAP_CHARS;
  }
  return pieces;
}

export type SearchHit = {
  chunkId: string;
  documentId: string;
  documentTitle: string;
  seq: number;
  content: string;
  score: number;
};

/** Test seam: inject a fake query-embedder (no key, no network). */
export type QueryEmbedder = (query: string) => Promise<number[] | null>;

async function defaultQueryEmbedder(query: string): Promise<number[] | null> {
  const vectors = await embedTexts([query], "query");
  return vectors?.[0] ?? null;
}

type FtsRow = {
  chunkId: string;
  documentId: string;
  documentTitle: string;
  seq: number;
  content: string;
  embedding: number[] | null;
  score: number;
};

async function ftsQuery(db: Db, spaceId: string, query: string): Promise<FtsRow[]> {
  const tsQuery = sql`websearch_to_tsquery('english', ${query})`;
  const rank = sql<number>`ts_rank(to_tsvector('english', ${chunks.content}), ${tsQuery})`;
  return db
    .select({
      chunkId: chunks.id,
      documentId: chunks.documentId,
      documentTitle: documents.title,
      seq: chunks.seq,
      content: chunks.content,
      embedding: chunks.embedding,
      score: rank,
    })
    .from(chunks)
    .innerJoin(documents, eq(chunks.documentId, documents.id))
    .where(
      and(
        eq(chunks.spaceId, spaceId),
        sql`to_tsvector('english', ${chunks.content}) @@ ${tsQuery}`,
      ),
    )
    .orderBy(desc(rank))
    .limit(CANDIDATE_POOL);
}

/**
 * Search a space's chunks. Lexical (FTS) always; cosine-reranked over the
 * candidate pool when the embeddings module is lit. Scope is the space —
 * ownership of the space itself is the caller's job (the repositories/routes
 * resolve the space first).
 */
export async function searchChunks(
  db: Db,
  spaceId: string,
  query: string,
  k = 8,
  embedQuery: QueryEmbedder = defaultQueryEmbedder,
): Promise<SearchHit[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];
  // websearch_to_tsquery ANDs terms — right for keyword search, too strict
  // for question-shaped queries ("how often do I feed the starter?" misses a
  // doc lacking "often"). When AND finds nothing, retry the same terms OR'd.
  let rows = await ftsQuery(db, spaceId, trimmed);
  if (rows.length === 0) {
    const orQuery = trimmed
      .split(/\s+/)
      .filter((w) => !/^(or|and|-.*)$/i.test(w))
      .join(" or ");
    if (orQuery && orQuery !== trimmed) {
      rows = await ftsQuery(db, spaceId, orQuery);
    }
  }

  let ordered = rows;
  if (features().embeddings) {
    try {
      const queryVector = await embedQuery(trimmed);
      if (queryVector) {
        ordered = [...rows].sort((a, b) => {
          const scoreA = a.embedding ? cosineSimilarity(queryVector, a.embedding) : -1;
          const scoreB = b.embedding ? cosineSimilarity(queryVector, b.embedding) : -1;
          return scoreB - scoreA;
        });
      }
    } catch {
      // Fail soft: an embeddings error never breaks search — lexical order stands.
    }
  }

  return ordered.slice(0, k).map((row) => ({
    chunkId: row.chunkId,
    documentId: row.documentId,
    documentTitle: row.documentTitle,
    seq: row.seq,
    content: row.content,
    score: row.score,
  }));
}
